//! Optional NVIDIA driver backend. No CUDA runtime or toolkit needed for CPU use.
use libloading::Library;
use std::{
    ffi::{CString, c_void},
    sync::{Mutex, OnceLock, mpsc},
    time::Duration,
};
type Pointer = *mut c_void;
type CudaResult<T> = Result<T, ()>;
type Call = unsafe extern "system" fn(Pointer) -> i32;
type Free = unsafe extern "system" fn(u64) -> i32;
fn check(r: i32) -> CudaResult<()> {
    if r == 0 { Ok(()) } else { Err(()) }
}
struct Context {
    raw: Pointer,
    destroy: Call,
}
impl Drop for Context {
    fn drop(&mut self) {
        unsafe {
            (self.destroy)(self.raw);
        }
    }
}
struct Buffer {
    addr: u64,
    free: Free,
}
impl Drop for Buffer {
    fn drop(&mut self) {
        unsafe {
            (self.free)(self.addr);
        }
    }
}
struct Device {
    function: Pointer,
    _context: Context,
    lib: Library,
}
impl Device {
    // Driver objects are created, used and destroyed on one dedicated thread.
    unsafe fn open() -> CudaResult<Self> {
        unsafe {
            #[cfg(windows)]
            let lib: Library =
                libloading::os::windows::Library::load_with_flags("nvcuda.dll", 0x800)
                    .map_err(|_| ())?
                    .into();
            #[cfg(not(windows))]
            let lib = Library::new("libcuda.so.1").map_err(|_| ())?;
            let init = lib
                .get::<unsafe extern "system" fn(u32) -> i32>(b"cuInit")
                .map_err(|_| ())?;
            check(init(0))?;
            let mut dev = 0;
            check(lib
                .get::<unsafe extern "system" fn(*mut i32, i32) -> i32>(b"cuDeviceGet")
                .map_err(|_| ())?(&mut dev, 0))?;
            let mut ctx = Context {
                raw: std::ptr::null_mut(),
                destroy: *lib.get::<Call>(b"cuCtxDestroy_v2").map_err(|_| ())?,
            };
            check(lib
                .get::<unsafe extern "system" fn(*mut Pointer, u32, i32) -> i32>(b"cuCtxCreate_v2")
                .map_err(|_| ())?(&mut ctx.raw, 0, dev))?;
            let mut module = std::ptr::null_mut();
            let ptx =
                CString::new(include_bytes!("../cuda/inspect.ptx").as_slice()).map_err(|_| ())?;
            check(lib
                .get::<unsafe extern "system" fn(*mut Pointer, *const c_void) -> i32>(
                    b"cuModuleLoadData",
                )
                .map_err(|_| ())?(
                &mut module, ptx.as_ptr().cast()
            ))?;
            let mut function = std::ptr::null_mut();
            check(lib
                .get::<unsafe extern "system" fn(*mut Pointer, Pointer, *const i8) -> i32>(
                    b"cuModuleGetFunction",
                )
                .map_err(|_| ())?(
                &mut function,
                module,
                c"inspect".as_ptr().cast(),
            ))?;
            Ok(Self {
                lib,
                function,
                _context: ctx,
            })
        }
    }
    unsafe fn buffer(&self, size: usize) -> CudaResult<Buffer> {
        unsafe {
            let mut buf = Buffer {
                addr: 0,
                free: *self.lib.get::<Free>(b"cuMemFree_v2").map_err(|_| ())?,
            };
            check(self
                .lib
                .get::<unsafe extern "system" fn(*mut u64, usize) -> i32>(b"cuMemAlloc_v2")
                .map_err(|_| ())?(&mut buf.addr, size))?;
            Ok(buf)
        }
    }
    unsafe fn count(&self, values: &[f64], mut low: f64, mut high: f64) -> CudaResult<u32> {
        // Inputs are bounded, nonempty and finite. The synchronous device-to-host copy
        // waits for kernel completion before allocations leave scope.
        unsafe {
            let size = std::mem::size_of_val(values);
            let mut data = self.buffer(size)?;
            let mut total = self.buffer(4)?;
            let mut n = values.len() as u32;
            let copy = self
                .lib
                .get::<unsafe extern "system" fn(u64, *const c_void, usize) -> i32>(
                    b"cuMemcpyHtoD_v2",
                )
                .map_err(|_| ())?;
            let mut r = 0u32;
            check(copy(data.addr, values.as_ptr().cast(), size))?;
            check(copy(total.addr, (&r as *const u32).cast(), 4))?;
            let mut params = [
                (&mut data.addr as *mut u64).cast(),
                (&mut n as *mut u32).cast(),
                (&mut low as *mut f64).cast(),
                (&mut high as *mut f64).cast(),
                (&mut total.addr as *mut u64).cast(),
            ];
            type Launch = unsafe extern "system" fn(
                Pointer,
                u32,
                u32,
                u32,
                u32,
                u32,
                u32,
                u32,
                Pointer,
                *mut Pointer,
                *mut Pointer,
            ) -> i32;
            check(self.lib.get::<Launch>(b"cuLaunchKernel").map_err(|_| ())?(
                self.function,
                n.div_ceil(256).min(1024),
                1,
                1,
                256,
                1,
                1,
                0,
                std::ptr::null_mut(),
                params.as_mut_ptr(),
                std::ptr::null_mut(),
            ))?;
            check(self
                .lib
                .get::<unsafe extern "system" fn(*mut c_void, u64, usize) -> i32>(
                    b"cuMemcpyDtoH_v2",
                )
                .map_err(|_| ())?(
                (&mut r as *mut u32).cast(), total.addr, 4
            ))?;
            if r > n {
                return Err(());
            }
            Ok(r)
        }
    }
}
struct Batch {
    values: std::sync::Arc<Vec<f64>>,
    low: f64,
    high: f64,
    reply: mpsc::Sender<CudaResult<u32>>,
}
static WORKER: OnceLock<Mutex<Option<mpsc::SyncSender<Batch>>>> = OnceLock::new();
fn worker() -> Mutex<Option<mpsc::SyncSender<Batch>>> {
    let (tx, rx) = mpsc::sync_channel::<Batch>(2);
    let ok = std::thread::Builder::new()
        .name("iqmrs-cuda".into())
        .spawn(move || {
            // Refuse acceleration unless an inclusive-boundary check succeeds.
            let Ok(device) = (unsafe { Device::open() }) else {
                return;
            };
            if unsafe { device.count(&[-1., 0., 1., 2.], 0., 1.) } != Ok(2) {
                return;
            }
            while let Ok(job) = rx.recv() {
                let result = unsafe { device.count(&job.values, job.low, job.high) };
                let _ = job.reply.send(result);
                if result.is_err() {
                    break;
                }
            }
        })
        .is_ok();
    Mutex::new(ok.then_some(tx))
}
pub fn inspect(values: Vec<f64>, low: f64, high: f64) -> (u32, &'static str) {
    let data = std::sync::Arc::new(values);
    let setting = std::env::var("IQMRS_COMPUTE").unwrap_or_default();
    if setting != "cpu" && (data.len() >= 65536 || setting == "cuda") {
        let (tx, rx) = mpsc::channel();
        let offered = WORKER.get_or_init(worker).lock().ok().is_some_and(|v| {
            v.as_ref().is_some_and(|w| {
                w.try_send(Batch {
                    values: data.clone(),
                    low,
                    high,
                    reply: tx,
                })
                .is_ok()
            })
        });
        if offered && let Ok(Ok(r)) = rx.recv_timeout(Duration::from_secs(10)) {
            return (r, "CUDA");
        }
        return (cpu(&data, low, high), "CPU fallback");
    }
    (cpu(&data, low, high), "CPU")
}
fn cpu(values: &[f64], lo: f64, hi: f64) -> u32 {
    values.iter().filter(|&&v| v < lo || v > hi).count() as u32
}
#[test]
fn inclusive_bounds_and_backend_parity() {
    let v: Vec<_> = (0..130000).map(|i| ((i % 7) as f64) - 3.).collect();
    let expect = cpu(&v, -1., 1.);
    let (actual, engine) = inspect(v, -1., 1.);
    eprintln!("Batch backend {engine}");
    assert_eq!(actual, expect);
    assert_eq!(inspect(vec![-1., 1., 1.01], -1., 1.).0, 1);
    if std::env::var_os("IQMRS_REQUIRE_CUDA_TEST").is_some() {
        assert_eq!(engine, "CUDA")
    }
}
