package com.calendarpg.app;

import android.app.Activity;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;

/**
 * 구글 애드몹 보상형 광고. show → { status: ok | closed | nofill | error | busy, code?: 애드몹 오류 번호 }.
 * 광고 단위 ID 가 없으면 구글이 공개한 테스트 광고가 나온다 (build.gradle).
 */
@CapacitorPlugin(name = "CalendaAds")
public class AdsPlugin extends Plugin {
    /** 받아 둔 광고는 1시간 뒤 못 쓰게 된다 */
    private static final long EXPIRE_MS = 55 * 60 * 1000L;

    private boolean started;
    private boolean loading;
    private RewardedAd ad;
    private long loadedAt;
    /** 광고를 기다리거나 보고 있는 호출 (한 번에 하나) */
    private PluginCall waiting;
    private boolean earned;

    @PluginMethod
    public void prepare(PluginCall call) {
        ui(() -> {
            start();
            call.resolve();
        });
    }

    @PluginMethod
    public void show(PluginCall call) {
        ui(() -> {
            if (waiting != null) {
                call.resolve(status("busy"));
                return;
            }
            start();
            waiting = call;
            if (ad != null && System.currentTimeMillis() - loadedAt < EXPIRE_MS) present();
            else {
                ad = null;
                loadAd();
            }
        });
    }

    private void ui(Runnable r) {
        getActivity().runOnUiThread(r);
    }

    private void start() {
        if (started) return;
        started = true;
        // 이용약관의 이용 연령(만 14세 이상)에 맞춘 광고 등급
        MobileAds.setRequestConfiguration(new RequestConfiguration.Builder()
            .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_T).build());
        new Thread(() -> MobileAds.initialize(getContext(), s -> ui(this::loadAd))).start();
    }

    private void loadAd() {
        if (loading || ad != null) return;
        loading = true;
        RewardedAd.load(getContext(), BuildConfig.ADMOB_REWARDED_ID, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override
            public void onAdLoaded(RewardedAd loaded) {
                loading = false;
                ad = loaded;
                loadedAt = System.currentTimeMillis();
                if (waiting != null) present();
            }

            @Override
            public void onAdFailedToLoad(LoadAdError e) {
                loading = false;
                Log.w("CalendaAds", "광고 불러오기 실패 " + e.getCode() + ": " + e.getMessage());
                finish(e.getCode() == AdRequest.ERROR_CODE_NO_FILL ? "nofill" : "error", e.getCode());
            }
        });
    }

    private void present() {
        Activity a = getActivity();
        // 기다리는 동안 앱을 벗어났으면 광고를 띄우지 않는다 (받아 둔 광고는 다음에 쓴다)
        if (!Field.appShowing) {
            finish("error");
            return;
        }
        RewardedAd now = ad;
        ad = null;
        earned = false;
        now.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override
            public void onAdDismissedFullScreenContent() {
                MainActivity.covered = false;
                finish(earned ? "ok" : "closed");
                loadAd();
            }

            @Override
            public void onAdFailedToShowFullScreenContent(AdError e) {
                MainActivity.covered = false;
                finish("error");
                loadAd();
            }
        });
        // 광고가 앱을 덮는 동안 '화면 위 용사'가 광고 위로 나오지 않게 한다 (광고를 가리면 애드몹 정책 위반)
        MainActivity.covered = true;
        now.show(a, reward -> earned = true);
    }

    private void finish(String s) {
        finish(s, -1);
    }

    private void finish(String s, int code) {
        PluginCall c = waiting;
        waiting = null;
        if (c == null) return;
        JSObject o = status(s);
        if (code >= 0) o.put("code", code);
        c.resolve(o);
    }

    private static JSObject status(String s) {
        return new JSObject().put("status", s);
    }
}
