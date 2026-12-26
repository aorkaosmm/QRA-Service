package com.calendarpg.app;

import android.graphics.Color;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

/**
 * 앱 화면 = 투명한 웹 화면(달력 · 메뉴) + 그 뒤의 필드화면(FieldView).
 * 웹 화면이 아래쪽 띠(#battle-strip)를 비워 두면 그 자리로 하나뿐인 필드가 보인다.
 */
public class MainActivity extends BridgeActivity {
    static volatile MainActivity current;
    /** 전면 광고 · 결제 창이 앱을 덮고 있다: 앱을 벗어난 것으로 치지 않아 '화면 위 용사'가 그 위로 나오지 않는다 */
    static volatile boolean covered;
    FieldView fieldView;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        CrashLog.install(this);
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(AdsPlugin.class);
        registerPlugin(BillingPlugin.class);
        registerPlugin(CalendarPlugin.class);
        super.onCreate(savedInstanceState);
        current = this;
        attachField();
        CrashLog.showIfAny(this);
    }

    private void attachField() {
        if (getBridge() == null) return;
        WebView wv = getBridge().getWebView();
        if (wv == null || !(wv.getParent() instanceof ViewGroup)) return;
        // 휴대폰 글자 크기 설정은 따르되, 도트 화면의 줄이 깨지지 않게 115%까지만
        wv.getSettings().setTextZoom(Math.round(Math.min(1.15f, getResources().getConfiguration().fontScale) * 100));
        ViewGroup parent = (ViewGroup) wv.getParent();
        fieldView = new FieldView(this);
        // 자리는 웹 화면이 알려 줄 때 띠 크기로 (그 전에는 0)
        parent.addView(fieldView, 0, new ViewGroup.MarginLayoutParams(0, 0));
        parent.setBackgroundColor(0xff17151f);
        wv.setBackgroundColor(Color.TRANSPARENT);
        // 웹 화면 자체가 옮겨지거나 크기가 바뀌면(시스템 바 · 화면 회전 등) 알고 있는 띠 자리로 다시 놓는다
        wv.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (l != ol || t != ot || r != or || b != ob) placeField();
        });
    }

    /** 마지막으로 받은 필드화면 자리 (웹 화면 기준 CSS 픽셀 x · y · w · h)와 앱 바탕색 */
    private double[] stripCss;
    private int stripBg = 0xff17151f;

    /** 웹 화면의 필드화면 자리 (CSS 픽셀) → 필드 뷰를 그 자리에 (부모 뷰 기준 픽셀) */
    void setStripCss(double x, double y, double w, double h, int background) {
        runOnUiThread(() -> {
            stripCss = new double[] { x, y, w, h };
            stripBg = background;
            placeField();
        });
    }

    /** 알고 있는 띠 자리로 필드 뷰를 놓는다 (UI 스레드) */
    private void placeField() {
        if (fieldView == null || stripCss == null || getBridge() == null) return;
        WebView wv = getBridge().getWebView();
        if (wv == null) return;
        float d = getResources().getDisplayMetrics().density;
        double x = stripCss[0];
        double y = stripCss[1];
        int l = (int) Math.round(x * d) + wv.getLeft();
        int t = (int) Math.round(y * d) + wv.getTop();
        int r = (int) Math.round((x + stripCss[2]) * d) + wv.getLeft();
        int b = (int) Math.round((y + stripCss[3]) * d) + wv.getTop();
        fieldView.place(l, t, r - l, b - t, stripBg);
    }

    @Override
    public void onResume() {
        super.onResume();
        Field.appShowing = true;
        if (fieldView != null) {
            fieldView.resume();
            placeField();
        }
        // 다시 열 때: 웹 화면에도 필드화면 자리를 몇 초 동안 다시 재어 달라고 (시스템 바 여백이 늦게 들어와도)
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView wv = getBridge().getWebView();
            wv.post(() -> wv.evaluateJavascript("window.__calendarRpgFieldSettle && window.__calendarRpgFieldSettle()", null));
        }
    }

    @Override
    public void onPause() {
        Field.appShowing = covered;
        if (fieldView != null) fieldView.pause();
        Field.get(this).save();
        WidgetFrames.flush(this);
        super.onPause();
    }

    @Override
    public void onDestroy() {
        if (current == this) current = null;
        covered = false;
        Field.appShowing = false;
        super.onDestroy();
    }
}
