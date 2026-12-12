use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/ocr_macos.m");

        let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR not set"));
        let obj_path = out_dir.join("ocr_macos.o");
        let lib_path = out_dir.join("libpagery_ocr_macos.a");

        let mut clang = Command::new("clang");
        clang.args(["-c", "-fobjc-arc", "-O2"]);

        match env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
            Ok("aarch64") => {
                clang.args(["-arch", "arm64"]);
            }
            Ok("x86_64") => {
                clang.args(["-arch", "x86_64"]);
            }
            _ => {}
        }

        let status = clang
            .arg("src/ocr_macos.m")
            .arg("-o")
            .arg(&obj_path)
            .status()
            .expect("failed to invoke clang for src/ocr_macos.m");
        assert!(status.success(), "clang failed compiling src/ocr_macos.m");

        let ar_status = Command::new("ar")
            .arg("rcs")
            .arg(&lib_path)
            .arg(&obj_path)
            .status()
            .expect("failed to invoke ar for libpagery_ocr_macos.a");
        assert!(
            ar_status.success(),
            "ar failed creating libpagery_ocr_macos.a"
        );

        println!("cargo:rustc-link-search=native={}", out_dir.display());
        println!("cargo:rustc-link-lib=static=pagery_ocr_macos");
        println!("cargo:rustc-link-lib=framework=Vision");
        println!("cargo:rustc-link-lib=framework=Foundation");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
        println!("cargo:rustc-link-lib=framework=ImageIO");
    }

    tauri_build::build()
}
