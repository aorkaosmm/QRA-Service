package com.calendarrpg.app;

import android.content.Context;
import android.graphics.Canvas;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;

/**
 * 앱 아래 필드화면. 투명한 웹 화면 바로 뒤, 웹 화면이 비워 둔 띠(#battle-strip) 자리에 딱 맞게 놓여서
 * 하나뿐인 필드를 그린다. 띠 크기만큼만 다시 그리므로 화면 전체를 매번 새로 그리지 않는다.
 * 터치는 웹 화면이 받아서 WidgetBridge.fieldTap 으로 넘겨준다.
 */
final class FieldView extends View {
    private final Field field;
    private final FieldRenderer renderer;
    private int fill = 0xff17151f;
    private boolean running = true;

    FieldView(Context c) {
        super(c);
        field = Field.get(c);
        renderer = new FieldRenderer(c, FieldRenderer.STRIP);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    /**
     * 필드화면 자리 (부모 뷰 기준 픽셀)와 앱 바탕색. 부모 바탕도 같은 색으로 칠해서
     * 웹 화면에서 비치는 다른 곳(가장자리 등)도 앱 바탕색으로 보이게 한다.
     */
    void place(int l, int t, int w, int h, int background) {
        fill = background;
        if (getParent() instanceof View) {
            View parent = (View) getParent();
            parent.setBackgroundColor(background);
            l -= parent.getPaddingLeft();
            t -= parent.getPaddingTop();
        }
        ViewGroup.LayoutParams p = getLayoutParams();
        if (p instanceof ViewGroup.MarginLayoutParams) {
            ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) p;
            int ww = Math.max(0, w);
            int hh = Math.max(0, h);
            if (lp.leftMargin != l || lp.topMargin != t || lp.width != ww || lp.height != hh) {
                lp.leftMargin = l;
                lp.topMargin = t;
                lp.width = ww;
                lp.height = hh;
                setLayoutParams(lp);
            }
        }
        invalidate();
    }

    void pause() {
        running = false;
    }

    void resume() {
        running = true;
        invalidate();
    }

    boolean isShowing() {
        return running && getWidth() > 0 && getHeight() > 0;
    }

    FieldRenderer renderer() {
        return renderer;
    }

    private void relayout() {
        renderer.layout(0, 0, Math.max(1, getWidth()), Math.max(1, getHeight()), getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        canvas.drawColor(fill);
        if (!running || getWidth() == 0 || getHeight() == 0) return;
        long now = SystemClock.uptimeMillis();
        field.advance(now);
        relayout();
        renderer.draw(canvas, field);
        WidgetFrames.tick(getContext(), field, now, false);
        postInvalidateOnAnimation();
    }

    /** 필드화면을 눌렀을 때 (필드화면 왼쪽 위 기준 픽셀) → "boss" · "slime" · "hero" · "" */
    String tap(float x, float y) {
        if (getWidth() == 0 || getHeight() == 0) return "";
        relayout();
        float[] w = renderer.toWorld(x, y);
        return field.tap(w[0], w[1]);
    }
}
