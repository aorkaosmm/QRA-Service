package com.calendarrpg.app;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;

import org.json.JSONArray;
import org.json.JSONObject;

/** 달력 위젯 그림: 이번 달 6주 칸 + 날마다 일정 몇 줄 (위젯 크기에 맞춰 그린다) */
final class CalendarRenderer {
    static final int BG = Color.parseColor("#E6191626");
    static final int LINE = Color.parseColor("#33FFFFFF");
    static final int TEXT = Color.parseColor("#ece9f5");
    static final int MUTED = Color.parseColor("#7d7796");
    static final int SUN = Color.parseColor("#ff6b81");
    static final int SAT = Color.parseColor("#6bb8ff");
    static final int GOLD = Color.parseColor("#ffd447");
    static final String[] WD = {"일", "월", "화", "수", "목", "금", "토"};

    private CalendarRenderer() {}

    /** w · h = 픽셀, dp = 1dp 의 픽셀 수 */
    static Bitmap render(JSONObject snap, int w, int h, float dp) {
        w = Math.max(80, w);
        h = Math.max(80, h);
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(bmp);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(BG);
        RectF all = new RectF(0, 0, w, h);
        cv.drawRoundRect(all, 20 * dp, 20 * dp, p);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(Math.max(1, dp));
        p.setColor(LINE);
        cv.drawRoundRect(new RectF(dp / 2, dp / 2, w - dp / 2, h - dp / 2), 20 * dp, 20 * dp, p);
        p.setStyle(Paint.Style.FILL);

        JSONObject month = snap == null ? null : snap.optJSONObject("month");
        float pad = 10 * dp;
        Paint tp = new Paint(Paint.ANTI_ALIAS_FLAG);
        tp.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        tp.setColor(TEXT);
        tp.setTextSize(15 * dp);
        if (month == null) {
            tp.setTextAlign(Paint.Align.CENTER);
            cv.drawText("앱을 한 번 열면 달력이 보여요", w / 2f, h / 2f, tp);
            return bmp;
        }
        // 머리말: 2026년 12월 · 오늘 임무 n/m
        float headH = 24 * dp;
        cv.drawText(month.optString("label"), pad, pad + 16 * dp, tp);
        tp.setTextSize(11 * dp);
        tp.setTypeface(Typeface.DEFAULT);
        tp.setColor(MUTED);
        tp.setTextAlign(Paint.Align.RIGHT);
        cv.drawText("오늘 임무 " + snap.optInt("done") + " / " + snap.optInt("total"), w - pad, pad + 15 * dp, tp);
        tp.setTextAlign(Paint.Align.LEFT);

        float top = pad + headH;
        float wdH = 16 * dp;
        float cellW = (w - pad * 2) / 7f;
        tp.setTextSize(10 * dp);
        tp.setTextAlign(Paint.Align.CENTER);
        for (int i = 0; i < 7; i++) {
            tp.setColor(i == 0 ? SUN : i == 6 ? SAT : MUTED);
            cv.drawText(WD[i], pad + cellW * i + cellW / 2, top + 11 * dp, tp);
        }
        top += wdH;
        JSONArray days = month.optJSONArray("days");
        int n = days == null ? 0 : days.length();
        int rows = Math.max(1, (n + 6) / 7);
        float cellH = (h - pad - top) / rows;
        Paint lp = new Paint();
        lp.setColor(LINE);
        lp.setStrokeWidth(Math.max(1, dp / 2));
        for (int r = 0; r <= rows; r++) cv.drawLine(pad, top + cellH * r, w - pad, top + cellH * r, lp);

        float numSize = Math.min(12 * dp, cellH * 0.28f);
        float evSize = Math.max(7 * dp, Math.min(10 * dp, cellH * 0.17f));
        float evH = evSize * 1.35f;
        Paint ep = new Paint(Paint.ANTI_ALIAS_FLAG);
        ep.setTextSize(evSize);
        for (int i = 0; i < n; i++) {
            JSONObject d = days.optJSONObject(i);
            if (d == null) continue;
            int col = i % 7;
            int row = i / 7;
            float x = pad + cellW * col;
            float y = top + cellH * row;
            boolean cur = d.optBoolean("cur");
            if (d.optBoolean("today")) {
                p.setColor(Color.argb(46, 255, 212, 71));
                cv.drawRoundRect(new RectF(x + dp, y + dp, x + cellW - dp, y + cellH - dp), 6 * dp, 6 * dp, p);
            }
            tp.setTextSize(numSize);
            tp.setTextAlign(Paint.Align.LEFT);
            tp.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
            int nc = col == 0 ? SUN : col == 6 ? SAT : TEXT;
            if (d.optBoolean("today")) nc = GOLD;
            tp.setColor(cur ? nc : Color.argb(90, Color.red(nc), Color.green(nc), Color.blue(nc)));
            cv.drawText(String.valueOf(d.optInt("d")), x + 3 * dp, y + numSize + 2 * dp, tp);

            JSONArray ev = d.optJSONArray("ev");
            int m = ev == null ? 0 : ev.length();
            float ey = y + numSize + 5 * dp;
            int fit = (int) Math.floor((y + cellH - 2 * dp - ey) / evH);
            int more = d.optInt("more");
            int shown = Math.min(m, Math.max(0, fit));
            if (shown < m + (more > 0 ? 1 : 0) && shown > 0 && shown == fit) shown -= 1; // '+n' 자리
            for (int k = 0; k < shown; k++) {
                JSONObject e = ev.optJSONObject(k);
                int c = QuestWidgetProvider.color(e.optString("c", null), Color.parseColor("#8b7cf6"));
                float bx = x + 2 * dp;
                float bw = cellW - 4 * dp;
                p.setColor(Color.argb(e.optBoolean("done") ? 60 : 150, Color.red(c), Color.green(c), Color.blue(c)));
                cv.drawRoundRect(new RectF(bx, ey, bx + bw, ey + evH - dp), 3 * dp, 3 * dp, p);
                ep.setColor(e.optBoolean("done") ? MUTED : Color.WHITE);
                String t = e.optString("t");
                int cut = ep.breakText(t, true, bw - 4 * dp, null);
                if (cut < t.length()) t = t.substring(0, Math.max(0, cut));
                cv.drawText(t, bx + 2 * dp, ey + evH - dp - evSize * 0.3f, ep);
                ey += evH;
            }
            int hidden = m - shown + more;
            if (hidden > 0 && ey + evH <= y + cellH + dp) {
                ep.setColor(MUTED);
                cv.drawText("+" + hidden, x + 3 * dp, ey + evSize, ep);
            } else if (hidden > 0 && shown == 0 && cellH > numSize + 4 * dp) {
                // 칸이 아주 작으면 점 하나로
                p.setColor(GOLD);
                cv.drawCircle(x + cellW - 6 * dp, y + 6 * dp, 2.5f * dp, p);
            }
        }
        return bmp;
    }
}
