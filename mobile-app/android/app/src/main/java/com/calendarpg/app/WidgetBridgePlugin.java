package com.calendarpg.app;

import android.app.WallpaperManager;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 웹(앱 화면) → 네이티브: 하나뿐인 필드(용사 정보 · 던전 활동 · 보상 연출 · 터치 · 사냥 기록),
 * 위젯 갱신, 위젯 추가 요청, 라이브 배경화면 설정 화면 열기, 일정 링크 열기
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    /** 무결성 점검 결과 (서명 · 디버거 · 에뮬레이터 · 루팅). 앱 화면이 제한 모드 판단에 쓴다. */
    @PluginMethod
    public void securityCheck(PluginCall call) {
        android.content.Context ctx = getContext();
        boolean trusted = Security.signatureTrusted(ctx);
        boolean dbgBuild = Security.debuggableBuild(ctx);
        boolean dbg = Security.debuggerAttached();
        JSObject r = new JSObject();
        r.put("signatureTrusted", trusted);
        r.put("debuggable", dbgBuild);
        r.put("debuggerAttached", dbg);
        r.put("emulator", Security.emulator());
        r.put("rooted", Security.rooted());
        r.put("tampered", !trusted || (!dbgBuild && dbg));
        call.resolve(r);
    }

    @PluginMethod
    public void refresh(PluginCall call) {
        WidgetUpdater.updateAll(getContext());
        call.resolve();
    }

    /** 놓인 달력 위젯 크기 (가장 큰 것, dp) — 없으면 count 0 */
    @PluginMethod
    public void calendarWidgetSize(PluginCall call) {
        int[] l = CalendarWidgetProvider.largest(getContext());
        JSObject r = new JSObject();
        r.put("count", l[0]);
        r.put("w", l[1]);
        r.put("h", l[2]);
        r.put("density", getContext().getResources().getDisplayMetrics().density);
        call.resolve(r);
    }

    /** 앱 달력을 그대로 뜬 그림 (PNG base64) → 달력 위젯 */
    @PluginMethod
    public void calendarShot(PluginCall call) {
        String png = call.getString("png", null);
        String day = call.getString("day", null);
        if (png == null || day == null) {
            call.reject("png/day");
            return;
        }
        try {
            CalendarWidgetProvider.saveShot(getContext(), png, day, call.getInt("dayStartHour", 0));
        } catch (Exception e) {
            call.reject("save", e);
            return;
        }
        WidgetUpdater.updateAll(getContext());
        call.resolve();
    }

    /* ── 하나뿐인 필드 ─────────────────────────────── */

    /** 용사 능력치 · 장비 · 말풍선 · 오늘 남은 동전 */
    @PluginMethod
    public void fieldSetup(PluginCall call) {
        JSObject o = call.getObject("setup", null);
        if (o != null) {
            Field.get(getContext()).setup(o);
            Lang.load(getContext());
            Store.prefs(getContext()).edit().putString(Field.PREF_SETUP, o.toString()).apply();
        }
        call.resolve();
    }

    /** 지금 하는 던전 활동 (없으면 null → 사냥터로 돌아간다) */
    @PluginMethod
    public void fieldActivity(PluginCall call) {
        JSObject a = call.getObject("activity", null);
        Field.get(getContext()).setActivity(a);
        Store.prefs(getContext()).edit().putString(Field.PREF_ACTIVITY, a == null ? "null" : a.toString()).apply();
        call.resolve();
    }

    /** 앱에서 생긴 일 (보상 · 레벨 업 · 물약 · 결과 · 보스 추가 피해 · 말풍선) */
    @PluginMethod
    public void fieldEvent(PluginCall call) {
        JSObject e = call.getObject("event", null);
        if (e != null) Field.get(getContext()).event(e);
        call.resolve();
    }

    /** 웹 화면에서 필드화면이 차지하는 자리 (CSS 픽셀) */
    @PluginMethod
    public void fieldRect(PluginCall call) {
        MainActivity a = MainActivity.current;
        if (a != null) {
            int bg = 0xff17151f;
            String s = call.getString("bg", null);
            if (s != null) {
                try {
                    bg = android.graphics.Color.parseColor(s.trim());
                } catch (IllegalArgumentException ignored) {
                    // 기본 바탕색
                }
            }
            a.setStripCss(call.getDouble("x", 0.0), call.getDouble("y", 0.0), call.getDouble("w", 0.0), call.getDouble("h", 0.0), bg);
        }
        call.resolve();
    }

    /** 필드화면 터치 (필드화면 왼쪽 위 기준 CSS 픽셀) → 무엇을 눌렀는지 */
    @PluginMethod
    public void fieldTap(PluginCall call) {
        MainActivity a = MainActivity.current;
        if (a == null || a.fieldView == null) {
            JSObject r = new JSObject();
            r.put("hit", "");
            call.resolve(r);
            return;
        }
        float d = getContext().getResources().getDisplayMetrics().density;
        float x = (float) (call.getDouble("x", 0.0) * d);
        float y = (float) (call.getDouble("y", 0.0) * d);
        a.runOnUiThread(() -> {
            JSObject r = new JSObject();
            r.put("hit", a.fieldView.tap(x, y));
            call.resolve(r);
        });
    }

    /** 필드 상태(체력 · 장소)와 그동안의 사냥 기록 (가져가면 기록은 비워진다) */
    @PluginMethod
    public void fieldTake(PluginCall call) {
        try {
            call.resolve(JSObject.fromJSONObject(Field.get(getContext()).take()));
        } catch (org.json.JSONException e) {
            call.resolve(new JSObject());
        }
    }

    /** 화면 위 용사: 권한·실행 상태 */
    @PluginMethod
    public void overlayStatus(PluginCall call) {
        JSObject r = new JSObject();
        r.put("permission", HeroOverlayService.canDraw(getContext()));
        r.put("running", HeroOverlayService.isRunning());
        r.put("wanted", "1".equals(Store.prefs(getContext()).getString(HeroOverlayService.PREF_ON, "0")));
        call.resolve(r);
    }

    /** '다른 앱 위에 표시' 허용 화면 열기 */
    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        JSObject r = new JSObject();
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            r.put("opened", true);
        } catch (ActivityNotFoundException e) {
            r.put("opened", false);
        }
        call.resolve(r);
    }

    @PluginMethod
    public void setOverlay(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        JSObject r = new JSObject();
        if (on && !HeroOverlayService.canDraw(getContext())) {
            r.put("running", false);
            r.put("permission", false);
            call.resolve(r);
            return;
        }
        if (on) HeroOverlayService.start(getContext());
        else HeroOverlayService.stop(getContext());
        r.put("running", on);
        r.put("permission", true);
        call.resolve(r);
    }

    @PluginMethod
    public void pinWidget(PluginCall call) {
        String kind = call.getString("kind", "quests");
        AppWidgetManager m = AppWidgetManager.getInstance(getContext());
        Class<?> cls = "hero".equals(kind) ? HeroWidgetProvider.class : QuestWidgetProvider.class;
        JSObject ret = new JSObject();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && m.isRequestPinAppWidgetSupported()) {
            ret.put("requested", m.requestPinAppWidget(new ComponentName(getContext(), cls), null, null));
        } else {
            ret.put("requested", false);
        }
        call.resolve(ret);
    }

    /** 일정 링크 → 브라우저 앱 (http · https 주소만). 열 앱이 없으면 opened=false */
    @PluginMethod
    public void openUrl(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("opened", WebLinks.open(getContext(), call.getString("url", "")));
        call.resolve(ret);
    }

    /** 카카오 SDK 로그인을 쓸 수 있는지 (네이티브 앱 키를 넣어 빌드했는지) */
    @PluginMethod
    public void kakaoAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", KakaoLogin.available());
        call.resolve(ret);
    }

    /** 카카오톡(또는 카카오계정)으로 로그인 → { idToken, accessToken } 또는 { error } */
    @PluginMethod
    public void kakaoLogin(PluginCall call) {
        String nonce = call.getString("nonce", null);
        if (getActivity() == null) {
            JSObject ret = new JSObject();
            ret.put("error", "unavailable");
            call.resolve(ret);
            return;
        }
        getActivity().runOnUiThread(() -> KakaoLogin.login(getActivity(), nonce, (idToken, accessToken, error) -> {
            JSObject ret = new JSObject();
            if (error != null) ret.put("error", error);
            if (idToken != null) ret.put("idToken", idToken);
            if (accessToken != null) ret.put("accessToken", accessToken);
            call.resolve(ret);
        }));
    }

    @PluginMethod
    public void openWallpaperPicker(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            Intent i = new Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER);
            i.putExtra(WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT, new ComponentName(getContext(), HeroWallpaperService.class));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            ret.put("opened", true);
        } catch (ActivityNotFoundException e) {
            try {
                Intent i = new Intent(WallpaperManager.ACTION_LIVE_WALLPAPER_CHOOSER);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
                ret.put("opened", true);
            } catch (ActivityNotFoundException e2) {
                ret.put("opened", false);
            }
        }
        call.resolve(ret);
    }
}
