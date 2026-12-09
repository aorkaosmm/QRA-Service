package com.calendarpg.app;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.os.Build;
import android.os.Debug;

import org.json.JSONObject;

import java.io.File;
import java.security.MessageDigest;

/**
 * 무결성 점검 (표준 수준): 앱 서명 · 디버거 · 디버그 빌드 · 에뮬레이터 · 루팅을 살핀다.
 * 기기에서 도는 코드라 완벽히 막을 수는 없고, 조작 비용을 높이고 서버 · 랭킹에 쓸 신호를 만드는 것이 목적.
 * 어떤 점검도 앱을 멈추지 않는다 — 결과만 돌려주고, 막을지는 부르는 쪽이 정한다. (오탐으로 정상 유저가 막히지 않게)
 */
final class Security {
    private Security() {}

    /** 이 앱을 서명한 인증서의 SHA-256 (소문자 16진, 콜론 없음). 못 구하면 빈 문자열. */
    static String signatureSha256(Context ctx) {
        try {
            PackageManager pm = ctx.getPackageManager();
            String pkg = ctx.getPackageName();
            Signature[] sigs;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo pi = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES);
                SigningInfo si = pi.signingInfo;
                if (si == null) return "";
                sigs = si.hasMultipleSigners() ? si.getApkContentsSigners() : si.getSigningCertificateHistory();
            } else {
                @SuppressWarnings("deprecation")
                PackageInfo pi = pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES);
                sigs = pi.signatures;
            }
            if (sigs == null || sigs.length == 0) return "";
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] hash = md.digest(sigs[0].toByteArray());
            StringBuilder sb = new StringBuilder(hash.length * 2);
            for (byte b : hash) sb.append(Character.forDigit((b >> 4) & 0xf, 16)).append(Character.forDigit(b & 0xf, 16));
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    /** 서명이 아는 키(테스트 키 · Play 앱 서명 키) 가운데 하나인가. 아는 키 목록이 비면 판단 보류(true). */
    static boolean signatureTrusted(Context ctx) {
        String mine = signatureSha256(ctx);
        if (mine.isEmpty()) return true;
        String list = BuildConfig.TRUSTED_SIGS == null ? "" : BuildConfig.TRUSTED_SIGS.trim();
        if (list.isEmpty()) return true;
        for (String s : list.split(",")) {
            if (mine.equalsIgnoreCase(s.trim())) return true;
        }
        return false;
    }

    static boolean debuggerAttached() {
        try {
            return Debug.isDebuggerConnected() || Debug.waitingForDebugger();
        } catch (Exception e) {
            return false;
        }
    }

    static boolean debuggableBuild(Context ctx) {
        try {
            return (ctx.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        } catch (Exception e) {
            return false;
        }
    }

    /** 에뮬레이터 추정 (빌드 지문 · 모델 · 하드웨어). 확실한 판정이 아니라 신호일 뿐. */
    static boolean emulator() {
        try {
            String fp = s(Build.FINGERPRINT);
            String model = s(Build.MODEL);
            String product = s(Build.PRODUCT);
            String hw = s(Build.HARDWARE);
            String brand = s(Build.BRAND);
            return fp.startsWith("generic") || fp.startsWith("unknown") || fp.contains("emulator")
                    || model.contains("google_sdk") || model.contains("emulator") || model.contains("android sdk")
                    || product.contains("sdk") || product.contains("emulator") || product.contains("simulator")
                    || hw.contains("goldfish") || hw.contains("ranchu") || hw.contains("vbox")
                    || (brand.startsWith("generic") && Build.DEVICE != null && Build.DEVICE.toLowerCase().startsWith("generic"));
        } catch (Exception e) {
            return false;
        }
    }

    /** 루팅 추정 (su 파일 · 테스트 키 빌드 태그 · 흔한 루팅 앱 경로). 확실한 판정이 아니다. */
    static boolean rooted() {
        try {
            String tags = s(Build.TAGS);
            if (tags.contains("test-keys")) return true;
            String[] paths = {
                "/system/app/Superuser.apk", "/sbin/su", "/system/bin/su", "/system/xbin/su",
                "/data/local/xbin/su", "/data/local/bin/su", "/system/sd/xbin/su",
                "/system/bin/failsafe/su", "/data/local/su", "/su/bin/su",
                "/system/xbin/daemonsu", "/system/xbin/magisk"
            };
            for (String p : paths) {
                if (new File(p).exists()) return true;
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    private static String s(String v) {
        return v == null ? "" : v.toLowerCase();
    }

    /** 웹(앱 화면)으로 넘길 점검 결과. */
    static JSONObject report(Context ctx) {
        JSONObject o = new JSONObject();
        try {
            boolean trusted = signatureTrusted(ctx);
            boolean dbgBuild = debuggableBuild(ctx);
            boolean dbg = debuggerAttached();
            boolean emu = emulator();
            boolean root = rooted();
            o.put("signatureTrusted", trusted);
            o.put("debuggable", dbgBuild);
            o.put("debuggerAttached", dbg);
            o.put("emulator", emu);
            o.put("rooted", root);
            // 요약: 재서명(서명 불일치) · 출시 빌드인데 디버깅 중이면 조작 가능성이 높다
            o.put("tampered", !trusted || (!dbgBuild && dbg));
        } catch (Exception e) {
            // 점검에 실패하면 정상으로 본다 (정상 유저를 막지 않는다)
            try { o.put("signatureTrusted", true); o.put("tampered", false); } catch (Exception ignore) {}
        }
        return o;
    }
}
