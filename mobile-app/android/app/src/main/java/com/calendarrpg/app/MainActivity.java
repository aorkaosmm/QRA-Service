package com.calendarrpg.app;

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
    FieldView fieldView;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        current = this;
        attachField();
    }

    private void attachField() {
        if (getBridge() == null) return;
        WebView wv = getBridge().getWebView();
        if (wv == null || !(wv.getParent() instanceof ViewGroup)) return;
        ViewGroup parent = (ViewGroup) wv.getParent();
        fieldView = new FieldView(this);
        // 자리는 웹 화면이 알려 줄 때 띠 크기로 (그 전에는 0)
        parent.addView(fieldView, 0, new ViewGroup.MarginLayoutParams(0, 0));
        parent.setBackgroundColor(0xff17151f);
        wv.setBackgroundColor(Color.TRANSPARENT);
    }

    /** 웹 화면의 필드화면 자리 (CSS 픽셀) → 필드 뷰를 그 자리에 (부모 뷰 기준 픽셀) */
    void setStripCss(double x, double y, double w, double h, int background) {
        runOnUiThread(() -> {
            if (fieldView == null || getBridge() == null) return;
            WebView wv = getBridge().getWebView();
            float d = getResources().getDisplayMetrics().density;
            int l = (int) Math.round(x * d) + wv.getLeft();
            int t = (int) Math.round(y * d) + wv.getTop();
            int r = (int) Math.round((x + w) * d) + wv.getLeft();
            int b = (int) Math.round((y + h) * d) + wv.getTop();
            fieldView.place(l, t, r - l, b - t, background);
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        Field.appShowing = true;
        if (fieldView != null) fieldView.resume();
    }

    @Override
    public void onPause() {
        Field.appShowing = false;
        if (fieldView != null) fieldView.pause();
        Field.get(this).save();
        WidgetFrames.flush(this);
        super.onPause();
    }

    @Override
    public void onDestroy() {
        if (current == this) current = null;
        super.onDestroy();
    }
}
