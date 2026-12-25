// One comparison per measured unit. Reduce rejects in shared memory before
// updating the counter. Both boundaries are inclusive acceptance limits.
extern "C" __global__ void inspect(const double* values, unsigned count,
                                 double lower, double upper, unsigned* rejected) {
    __shared__ unsigned block_sum[256];
    unsigned t = threadIdx.x;
    unsigned i = blockIdx.x * blockDim.x + t;
    unsigned bad = 0;
    for (; i < count; i += blockDim.x * gridDim.x) {
        double v = values[i];
        bad += (v < lower || v > upper);
    }
    block_sum[t] = bad;
    __syncthreads();
    for (unsigned offset = 128; offset > 0; offset >>= 1) {
        if (t < offset) block_sum[t] += block_sum[t + offset];
        __syncthreads();
    }
    if (!t) atomicAdd(rejected, block_sum[0]);
}
