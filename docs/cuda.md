# Batch inspection with CUDA

IQMRS receives small counter windows and can also import individual measurements. Counter processing takes a few arithmetic operations per window. The repeated work is comparing up to one million measurements against a parameter's bounds and counting failures. The installed Rust service can offload that step to an NVIDIA GPU. This release has no camera or image-processing pipeline.

## Execution path

1. Publish a parameter with lower and upper limits and a unit. Select it in **Overview → Import measurements**. Each value represents one inspected part.
2. The server checks the revision, the number of values and the numerical range. It retains the input values in order. A value exactly equal to a limit passes. A value strictly outside the limits counts as one reject.
3. [Rust dispatch](../src/compute.rs) loads the NVIDIA driver at runtime on Windows or Linux. A dedicated worker holds the device context and kernel. The startup fixture checks both boundaries and two failing readings. The [CUDA kernel](../cuda/inspect.cu) compares binary64 measurements, reduces reject counts within each block of 256 threads, then adds one count per block to the final total.
4. The driver returns a single reject count. The server checks the plan version again before committing. Email, escalation, role enforcement, audit records, incident logic and the rate decision stay on the server CPU. The database lock is released while the comparisons run.
5. The current reading and CSV identify the engine as **CPU**, **CUDA** or **CPU fallback**. A missing driver, missing device, incompatible PTX, failed startup check, unavailable queue, driver error or 10-second response timeout runs the same comparisons on the CPU. Restart after fixing the driver to initialize a new worker.

| Server setting | Selection |
| --- | --- |
| `IQMRS_COMPUTE` unset | CPU below 65,536 readings. Attempt CUDA from that size. |
| `IQMRS_COMPUTE=cpu` | Always CPU. |
| `IQMRS_COMPUTE=cuda` | Attempt the GPU even for small batches. Allow CPU fallback. |

The embedded PTX 8.8 targets compute capability 7.5 or later and requires a driver capable of JIT compilation for that PTX. No toolkit is required for ordinary execution. The installed limit is one million finite values of magnitude at most 10¹² per batch, subject to a 24 MB JSON request limit. The signed-in team Worker is CPU-only, accepts at most 10,000 values per batch and limits requests to 350,000 bytes. Browser rehearsals remain independent.

## Verification on a target machine

The release checks compiled the kernel using CUDA 12.9 NVRTC, assembled its PTX with NVIDIA ptxas for sm_75, and exercised the CPU fallback on a computer without a CUDA device. A successful fallback cannot establish GPU throughput or latency. The default selection threshold is provisional. Host-to-device transfers, JSON decoding and evidence storage can outweigh the GPU comparison time.

Use a test installation with no external mail route. Run the hardware test from a source checkout with Rust installed. It fails if the GPU was not actually used.

```sh
nvidia-smi
IQMRS_COMPUTE=cuda IQMRS_REQUIRE_CUDA_TEST=1 cargo test --locked inclusive_bounds_and_backend_parity -- --nocapture
```

On Windows PowerShell, set the variables in the current terminal.

```powershell
$env:IQMRS_COMPUTE = "cuda"
$env:IQMRS_REQUIRE_CUDA_TEST = "1"
cargo test --locked inclusive_bounds_and_backend_parity -- --nocapture
Remove-Item Env:IQMRS_REQUIRE_CUDA_TEST
Remove-Item Env:IQMRS_COMPUTE
```

Compare identical synthetic batches at 1,024, 65,536, 262,144 and 1,000,000 readings in CPU and CUDA modes. Include negatives, exact bounds, adjacent representable values, all-pass and all-fail batches. Record the engine, reject count, severity, cold-start time, warmed median and 95th percentile end-to-end times with hardware and driver details. Keep CPU mode if counts differ or acceleration does not help the actual workload. Check failure handling by rerunning in a CPU-only environment.

## Rebuild the embedded kernel

The normal Cargo build embeds [inspect.ptx](../cuda/inspect.ptx) from the source tree. If changing the kernel, use an approved toolkit, specify the NVRTC library path, then rebuild the service. Example Linux commands follow.

```sh
python cuda/compile.py /usr/local/cuda/lib64/libnvrtc.so
ptxas -arch=sm_75 cuda/inspect.ptx -o /tmp/iqmrs-inspect.cubin
cargo build --locked --release
```

Review the generated PTX and run the device test. Redistribute neither the driver nor a plant dataset with this project.
