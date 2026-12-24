use std::env;

fn main() {
    tauri_build::build();

    let feq_dir = "feq_c";
    let sources = [
        "feq_c/qmxy_kernels.c",
        "feq_c/qmxy_ops.c",
        "feq_c/qmxy_vision.c",
        "feq_c/qmxy_gpu_stub.c",
        "feq_c/qmxy_muse_glimmer_30b.c",
        "feq_c/qmxy_qwen4_256.c",
    ];
    let headers = [
        "feq_c/feq_embedded.h",
        "feq_c/qmxy_platform.h",
        "feq_c/qmxy_f16_compat.h",
        "feq_c/qmxy_kernels.h",
        "feq_c/qmxy_kernels_portable.c",
        "feq_c/qmxy_ops.h",
        "feq_c/qmxy_vision.h",
        "feq_c/qmxy_gpu.h",
        "feq_c/qmxy_dflash2.h",
    ];

    for f in sources.iter().chain(headers.iter()) {
        println!("cargo:rerun-if-changed={}", f);
    }

    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let target_arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    let target_env = env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();

    let mut build = cc::Build::new();
    build
        .include(feq_dir)
        .define("QMXY_EMBEDDED_LIB", None)
        .warnings(false);

    for src in &sources {
        build.file(src);
    }

    if target_env == "msvc" {
        build
            .flag("/O2")
            .flag("/std:c11")
            .flag("/experimental:c11atomics")
            .define("_CRT_SECURE_NO_WARNINGS", None);
        if target_arch == "x86_64" {
            build.flag("/arch:AVX2");
        }
        println!("cargo:rustc-link-lib=psapi");
    } else if target_os == "android" {
        build.flag("-O3").flag("-std=c11");
        if target_arch == "aarch64" {
            build.flag("-march=armv8-a+fp+simd");
        } else {
            build.define("QMXY_FORCE_SCALAR", None);
        }
        // Android Bionic includes pthread inside libc; do NOT link -lpthread separately.
        println!("cargo:rustc-link-lib=m");
    } else if target_os == "macos" {
        build.flag("-O3").flag("-std=c11");
        if target_arch == "aarch64" {
            build.define("QMXY_USE_ACCELERATE", None);
            println!("cargo:rustc-link-lib=framework=Accelerate");
        } else if target_arch == "x86_64" {
            build.flag("-mavx2").flag("-mfma").flag("-mf16c");
        } else {
            build.define("QMXY_FORCE_SCALAR", None);
        }
    } else if target_os == "linux" {
        build.flag("-O3").flag("-std=c11").flag("-pthread");
        if target_arch == "x86_64" {
            build.flag("-mavx2").flag("-mfma").flag("-mf16c");
        } else if target_arch == "aarch64" {
            build.flag("-march=armv8-a+fp+simd");
        } else {
            build.define("QMXY_FORCE_SCALAR", None);
        }
        println!("cargo:rustc-link-lib=m");
        println!("cargo:rustc-link-lib=pthread");
    } else {
        build.flag("-O3").flag("-std=c11").define("QMXY_FORCE_SCALAR", None);
    }

    build.compile("feq_embedded");
}
