package com.calendarpg.app;

import android.app.Activity;
import android.content.Context;

import com.kakao.sdk.auth.AuthCodeClient;
import com.kakao.sdk.auth.model.OAuthToken;
import com.kakao.sdk.common.KakaoSdk;
import com.kakao.sdk.common.model.AuthError;
import com.kakao.sdk.common.model.AuthErrorCause;
import com.kakao.sdk.common.model.ClientError;
import com.kakao.sdk.common.model.ClientErrorCause;
import com.kakao.sdk.user.UserApiClient;

import kotlin.Unit;
import kotlin.jvm.functions.Function2;

/**
 * 카카오 로그인 (카카오 SDK): 카카오톡 앱이 있으면 앱으로, 없으면 카카오계정 화면으로 로그인해 ID 토큰을 받는다.
 * 받은 ID 토큰은 웹 화면이 Supabase 에 넘겨 로그인한다 (브라우저에 Supabase 주소가 뜨지 않음).
 * 네이티브 앱 키는 빌드할 때 넣는다 (KAKAO_NATIVE_APP_KEY). 키가 없으면 available() = false → 예전 브라우저 로그인.
 */
final class KakaoLogin {
    private KakaoLogin() {}

    interface Result {
        void done(String idToken, String accessToken, String error);
    }

    private static boolean inited;

    static String key() {
        return BuildConfig.KAKAO_NATIVE_APP_KEY == null ? "" : BuildConfig.KAKAO_NATIVE_APP_KEY.trim();
    }

    static boolean available() {
        return !key().isEmpty();
    }

    private static boolean failed;

    /** 로그인 버튼을 누를 때만 초기화한다. 실패해도 앱이 꺼지지 않고 브라우저 로그인으로 */
    static synchronized boolean init(Context ctx) {
        if (inited) return true;
        if (failed || !available()) return false;
        try {
            KakaoSdk.init(ctx.getApplicationContext(), key());
            inited = true;
        } catch (Throwable t) {
            failed = true;
            android.util.Log.e("CalendaRPG", "Kakao SDK init failed", t);
            CrashLog.save(ctx, t);
        }
        return inited;
    }

    /** nonce 는 Supabase 에 넘길 값의 SHA-256(hex) — ID 토큰에 그대로 들어간다 */
    static void login(Activity activity, String hashedNonce, Result out) {
        if (!available()) {
            out.done(null, null, "unavailable");
            return;
        }
        if (!init(activity)) {
            out.done(null, null, "unavailable");
            return;
        }
        UserApiClient api = UserApiClient.Companion.getInstance();
        Function2<OAuthToken, Throwable, Unit> account = (token, error) -> {
            finish(token, error, out);
            return Unit.INSTANCE;
        };
        if (!api.isKakaoTalkLoginAvailable(activity)) {
            api.loginWithKakaoAccount(activity, null, null, hashedNonce, account);
            return;
        }
        api.loginWithKakaoTalk(activity, AuthCodeClient.DEFAULT_REQUEST_CODE, hashedNonce, (token, error) -> {
            // 카카오톡에서 직접 취소했으면 그대로 취소. 앱 설정 문제(키 해시 미등록 등)는 카카오계정 화면에서도 똑같이 막히므로
            // 로그인을 두 번 시키지 않고 바로 알린다(→ 브라우저 로그인). 그 밖의 실패(카카오톡에 계정이 없음 등)는 카카오계정 화면으로
            if (error != null && !isCancel(error) && !isConfig(error)) {
                api.loginWithKakaoAccount(activity, null, null, hashedNonce, account);
            } else {
                finish(token, error, out);
            }
            return Unit.INSTANCE;
        });
    }

    static boolean isCancel(Throwable e) {
        return e instanceof ClientError && ((ClientError) e).getReason() == ClientErrorCause.Cancelled;
    }

    /** 카카오 개발자 콘솔 설정 문제: 이 앱 서명의 키 해시 · 패키지 이름이 등록되지 않음 */
    static boolean isConfig(Throwable e) {
        return e instanceof AuthError && ((AuthError) e).getReason() == AuthErrorCause.Misconfigured;
    }

    private static void finish(OAuthToken token, Throwable error, Result out) {
        if (error != null) {
            android.util.Log.w("CalendaRPG", "Kakao login failed", error);
            out.done(null, null, isCancel(error) ? "cancelled" : isConfig(error) ? "config" : String.valueOf(error.getMessage()));
        } else if (token == null || token.getIdToken() == null) {
            // ID 토큰이 없으면 카카오 디벨로퍼스에서 OpenID Connect 가 꺼져 있는 것
            out.done(null, null, "no-id-token");
        } else {
            out.done(token.getIdToken(), token.getAccessToken(), null);
        }
    }
}
