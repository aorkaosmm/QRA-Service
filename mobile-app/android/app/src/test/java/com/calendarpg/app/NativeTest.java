package com.calendarpg.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.Application;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.drawable.BitmapDrawable;
import android.os.Looper;
import android.text.Spanned;
import android.text.style.BackgroundColorSpan;
import android.text.style.ForegroundColorSpan;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;

import androidx.test.core.app.ApplicationProvider;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadow.api.Shadow;
import org.robolectric.shadows.ShadowAppWidgetManager;
import org.robolectric.shadows.ShadowPendingIntent;
import org.robolectric.shadows.ShadowSettings;
import org.robolectric.shadows.ShadowSystemClock;
import org.robolectric.shadows.ShadowWindowManagerImpl;

import java.io.File;
import java.io.FileOutputStream;
import java.time.Duration;
import java.util.Locale;

/** 하나뿐인 필드(앱 필드화면 · 라이브 배경화면 · 화면 위 용사 · 위젯)와 위젯 네이티브 코드 점검 (Robolectric 실제 그래픽 모드) */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class NativeTest {
    private Context ctx;
    private long up = 1_000_000L;
    private static final String SNAP = "{\"v\":1,\"today\":\"2026-11-27\",\"dateLabel\":\"11월 27일 (금)\",\"done\":1,\"total\":5,"
            + "\"items\":[{\"k\":\"daily\",\"id\":\"d1\",\"day\":\"2026-11-27\",\"title\":\"점심 식사\",\"time\":\"12:30\",\"done\":false},"
            + "{\"k\":\"task\",\"id\":\"t1\",\"day\":\"2026-11-27\",\"title\":\"분기 보고서 제출\",\"time\":\"\",\"done\":false},"
            + "{\"k\":\"daily\",\"id\":\"d2\",\"day\":\"2026-11-27\",\"title\":\"공부 1시간\",\"time\":\"\",\"done\":true}],"
            + "\"hero\":{\"name\":\"용사\",\"level\":7,\"xp\":120,\"xpNext\":300,\"hp\":80,\"maxHp\":140,\"gold\":512,\"slimes\":42},"
            + "\"gear\":{\"weapon\":\"legendary\",\"helmet\":\"rare\",\"armor\":\"epic\",\"cape\":\"legendary\"}}";
    private static final String SETUP = "{\"maxHp\":140,\"atk\":14,\"def\":4,\"level\":7,\"crit\":0.1,\"critMult\":1.8,"
            + "\"name\":\"용사\",\"chatter\":\"오늘 임무 3개 남았어요!\",\"coinsLeft\":60,"
            + "\"gear\":{\"weapon\":\"legendary\",\"helmet\":\"rare\",\"armor\":\"epic\",\"cape\":\"legendary\",\"weaponType\":\"sword\"},"
            + "\"spawn\":{\"min\":1,\"max\":2,\"alive\":2}}";

    @Before
    public void setUp() throws Exception {
        ctx = ApplicationProvider.getApplicationContext();
        Store.prefs(ctx).edit().clear().commit();
        Store.prefs(ctx).edit().putString(Lang.PREF, "ko").commit();
        Lang.load(ctx);
        Store.saveSnapshot(ctx, new JSONObject(SNAP));
        Field.reset();
        Field.wallOffset = 0;
        Field.appShowing = false;
        Field.wallpaperShowing.set(0);
        WidgetFrames.reset();
    }

    @After
    public void tearDown() {
        Field.reset();
        Field.wallOffset = 0;
        Field.appShowing = false;
        Field.wallpaperShowing.set(0);
    }

    private static void save(Bitmap b, String name) throws Exception {
        File f = new File(System.getProperty("user.dir"), "build/test-out/" + name);
        f.getParentFile().mkdirs();
        try (FileOutputStream out = new FileOutputStream(f)) {
            b.compress(Bitmap.CompressFormat.PNG, 100, out);
        }
    }

    private Field field() throws Exception {
        Field f = Field.get(ctx);
        f.setup(new JSONObject(SETUP));
        f.advance(up);
        return f;
    }

    /** 화면이 보이는 것처럼 필드 시간을 1/30초씩 흘린다 (실제 시각도 같이) */
    private void run(Field f, long ms) {
        for (long t = 0; t < ms; t += 33) {
            up += 33;
            Field.wallOffset += 33;
            f.advance(up);
        }
    }

    /** cond 가 될 때까지 (최대 ms) */
    private boolean runUntil(Field f, long ms, java.util.function.BooleanSupplier cond) {
        for (long t = 0; t < ms; t += 33) {
            if (cond.getAsBoolean()) return true;
            run(f, 33);
        }
        return cond.getAsBoolean();
    }

    private Bitmap render(Field f, int style, int w, int h) {
        FieldRenderer r = new FieldRenderer(ctx, style);
        r.layout(0, 0, w, h, 2.625f);
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        r.draw(new Canvas(b), f);
        return b;
    }

    private static int painted(Bitmap b, int y0, int y1) {
        int n = 0;
        for (int y = y0; y < y1; y += 2) for (int x = 0; x < b.getWidth(); x += 2) if (Color.alpha(b.getPixel(x, y)) > 0) n++;
        return n;
    }

    private JSONObject raid(long startAt, int hp, int perSec) throws Exception {
        JSONObject a = new JSONObject();
        a.put("kind", "raid");
        a.put("key", "raid:" + startAt);
        a.put("name", "레이드 1단계");
        a.put("gate", "fort");
        a.put("theme", new JSONObject().put("sky", new JSONArray().put("#0f2418").put("#24553a")).put("ground", "#3f7a43").put("accent", "#ff9f43"));
        a.put("boss", new JSONObject().put("name", "끈적끈적 왕슬라임").put("color", "green").put("crown", true).put("horns", false)
                // 앱이 보내는 것과 같은 공격 3가지 (raid-from-app.json 은 1단계 레이드)
                .put("skills", new JSONObject(resource("raid-from-app.json")).getJSONObject("activity").getJSONObject("boss").getJSONArray("skills")));
        a.put("hp", hp);
        a.put("T", 60);
        a.put("fromSec", 0);
        a.put("startAt", startAt);
        a.put("arriveAt", startAt);
        JSONArray per = new JSONArray();
        JSONArray top = new JSONArray();
        for (int i = 0; i < 60; i++) {
            per.put(perSec);
            top.put(new JSONArray().put(perSec / 2).put(perSec / 4));
        }
        a.put("perSec", per);
        a.put("top2", top);
        a.put("allies", new JSONArray()
                .put(new JSONObject().put("weapon", "epic").put("armor", "rare").put("weaponType", "bow"))
                .put(new JSONObject().put("weapon", "rare").put("helmet", "epic").put("weaponType", "staff")));
        return a;
    }

    // ── 도트 그림 ───────────────────────────────

    /** 달력 위젯 요약: 2026년 12월 (1일 = 화요일) 6주, 날마다 일정 몇 개 */
    private static JSONObject monthSnap() throws Exception {
        JSONObject snap = new JSONObject(SNAP);
        JSONObject month = new JSONObject();
        month.put("label", "2026년 12월");
        JSONArray days = new JSONArray();
        String[] titles = {"팀 회의", "분기 보고서 제출", "헬스장", "엄마 생신", "치과 예약", "스터디", "장보기"};
        String[] colors = {"#8b7cf6", "#ff6b81", "#4ade80", "#ffd447", "#6bb8ff"};
        for (int i = 0; i < 42; i++) {
            int d = i - 1;
            JSONObject day = new JSONObject();
            boolean cur = d >= 1 && d <= 31;
            day.put("d", cur ? d : d < 1 ? 30 + d : d - 31);
            day.put("cur", cur);
            day.put("today", d == 7);
            JSONArray ev = new JSONArray();
            int n = (i * 7) % 5;
            for (int k = 0; k < Math.min(4, n); k++) {
                ev.put(new JSONObject().put("t", titles[(i + k) % titles.length]).put("c", colors[(i + k) % colors.length]).put("done", d < 7 && k == 0));
            }
            day.put("ev", ev);
            day.put("more", n > 4 ? n - 4 : (i == 9 ? 3 : 0));
            days.put(day);
        }
        month.put("days", days);
        snap.put("month", month);
        return snap;
    }

    @Test
    public void calendarQueryHasOneMarkPerCalendar() {
        assertEquals("?", CalendarPlugin.marks(1));
        assertEquals("?,?,?", CalendarPlugin.marks(3));
    }

    @Test
    public void calendarWidgetDrawsMonthAtAnySize() throws Exception {
        JSONObject snap = monthSnap();
        Bitmap big = CalendarRenderer.render(snap, 1080, 1700, 2.75f);
        save(big, "widget-calendar-big.png");
        Bitmap small = CalendarRenderer.render(snap, 560, 560, 2.0f);
        save(small, "widget-calendar-small.png");
        assertTrue("달력 칸이 그려져야 함", painted(big, 0, big.getHeight()) > 100000);
        // 오늘 칸(8일 = 9번째 칸)에 금색 강조
        assertNotEquals(Color.TRANSPARENT, big.getPixel(big.getWidth() / 2, big.getHeight() / 2));
        Bitmap none = CalendarRenderer.render(null, 400, 400, 2f);
        assertNotNull(none);
        // 위젯 제공자: 요약이 있으면 달력 그림을 붙인다
        Store.saveSnapshot(ctx, snap);
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        assertNotNull(CalendarWidgetProvider.build(ctx, m, 7));
    }

    @Test
    public void calendarWidgetShowsAppCalendarShotOnlyForToday() throws Exception {
        // 앱이 뜬 달력 그림(빨간 400x350) → 오늘 날짜면 위젯 크기에 맞춰(비율 유지) 그대로, 날짜가 지나면 쓰지 않는다
        Bitmap app = Bitmap.createBitmap(400, 350, Bitmap.Config.ARGB_8888);
        app.eraseColor(Color.RED);
        java.io.ByteArrayOutputStream png = new java.io.ByteArrayOutputStream();
        app.compress(Bitmap.CompressFormat.PNG, 100, png);
        String b64 = android.util.Base64.encodeToString(png.toByteArray(), android.util.Base64.NO_WRAP);
        long now = System.currentTimeMillis();
        CalendarWidgetProvider.saveShot(ctx, b64, CalendarWidgetProvider.todayKey(0, now), 0);
        Bitmap shot = CalendarWidgetProvider.shotFor(ctx, 800, 1000, now);
        assertNotNull(shot);
        assertEquals(800, shot.getWidth());
        assertEquals(700, shot.getHeight());
        assertEquals(Color.RED, shot.getPixel(400, 350));
        assertNull("다음 날에는 옛 그림을 쓰지 않는다", CalendarWidgetProvider.shotFor(ctx, 800, 1000, now + 86_400_000L));
        // 하루 시작 시각: 새벽 4시 시작이면 새벽 2시는 아직 전날
        java.util.Calendar c = java.util.Calendar.getInstance();
        c.set(2026, java.util.Calendar.DECEMBER, 8, 2, 0, 0);
        assertEquals("2026-12-07", CalendarWidgetProvider.todayKey(4, c.getTimeInMillis()));
        assertNotNull(CalendarWidgetProvider.build(ctx, AppWidgetManager.getInstance(ctx), 7));
    }

    @Test
    public void heroUsesGearColors() throws Exception {
        JSONObject gear = new JSONObject(SNAP).getJSONObject("gear");
        Bitmap b = PixelArt.hero(ctx, "idle0", gear, 8, false);
        assertEquals(32 * 8, b.getWidth());
        assertEquals(24 * 8, b.getHeight());
        save(b, "hero-legendary.png");
        Bitmap plain = PixelArt.hero(ctx, "idle0", new JSONObject("{\"weapon\":\"common\"}"), 8, false);
        assertTrue(!b.sameAs(plain));
        assertNotEquals(Color.TRANSPARENT, b.getPixel((8 + 7) * 8 + 4, (8 + 3) * 8 + 4));
        Bitmap blink = PixelArt.hero(ctx, "blink", gear, 8, false);
        assertTrue("눈 감은 자세도 그려져야 함", painted(blink, 0, blink.getHeight()) > 100);
    }

    @Test
    public void heroHoldsJobWeapon() throws Exception {
        JSONObject sword = new JSONObject("{\"weapon\":\"rare\",\"weaponType\":\"sword\"}");
        JSONObject bow = new JSONObject("{\"weapon\":\"rare\",\"weaponType\":\"bow\"}");
        JSONObject staff = new JSONObject("{\"weapon\":\"rare\",\"weaponType\":\"staff\"}");
        JSONObject old = new JSONObject("{\"weapon\":\"rare\"}");
        Bitmap s = PixelArt.hero(ctx, "atk1", sword, 6, false);
        Bitmap b = PixelArt.hero(ctx, "atk1", bow, 6, false);
        Bitmap st = PixelArt.hero(ctx, "atk1", staff, 6, false);
        assertFalse("궁수는 활", s.sameAs(b));
        assertFalse("마법사는 지팡이", s.sameAs(st));
        assertTrue("예전 요약(무기 종류 없음)은 검", s.sameAs(PixelArt.hero(ctx, "atk1", old, 6, false)));
    }

    // ── 하나뿐인 필드 ───────────────────────────────

    @Test
    public void oneFieldLooksTheSameOnEverySurface() throws Exception {
        Field f = field();
        run(f, 7000);
        assertTrue("슬라임이 나와 있어야 함", f.slimes.size() > 0);
        assertTrue("싱글턴: 어디서 불러도 같은 필드", f == Field.get(ctx));
        // 앱 필드화면(412dp 폭 × 112dp, 2.625배) · 라이브 배경화면(1080×2400) · 화면 위 용사(140dp 띠)
        Bitmap strip = render(f, FieldRenderer.STRIP, 1080, 294);
        Bitmap wall = render(f, FieldRenderer.WALLPAPER, 1080, 2400);
        Bitmap over = render(f, FieldRenderer.OVERLAY, 1080, 385);
        save(strip, "field-strip.png");
        save(wall, "field-wallpaper.png");
        save(over, "field-overlay.png");
        int band = Field.H * 5;  // 세계 높이 56도트 × 5배
        int wallTop = Math.round(2400 * 0.8f / 5) * 5 - band;
        int diff = 0;
        for (int y = 0; y < band; y++) {
            for (int x = 0; x < 1080; x++) if (strip.getPixel(x, 294 - band + y) != wall.getPixel(x, wallTop + y)) diff++;
        }
        assertEquals("앱 필드화면과 배경화면의 세계 띠는 픽셀까지 같아야 함", 0, diff);
        // 화면 위 용사는 배경만 없고 용사 · 슬라임은 같은 자리 같은 색
        int same = 0;
        int opaque = 0;
        for (int y = 0; y < band; y++) {
            for (int x = 0; x < 1080; x++) {
                int c = over.getPixel(x, 385 - band + y);
                if (Color.alpha(c) != 255) continue;
                opaque++;
                if (c == wall.getPixel(x, wallTop + y)) same++;
            }
        }
        assertTrue("화면 위 용사에 용사 · 슬라임이 그려져야 함", opaque > 2000);
        assertEquals("불투명한 픽셀은 배경화면과 같아야 함", opaque, same);
        assertEquals("화면 위 용사 배경은 투명", 0, Color.alpha(over.getPixel(2, 2)));
    }

    @Test
    public void heroFaintsRestsAtInnEatsAndDashesBack() throws Exception {
        Field f = field();
        run(f, 1000);
        Field.Slime s = new Field.Slime();
        s.atk = 9999;
        s.x = f.hero.x + 4;
        s.face = -1;
        s.kind = "normal";
        s.color = "red";
        f.hitHero(s);
        assertEquals("faint", f.hero.state);
        assertTrue(f.status().getBoolean("fainted"));
        assertTrue(runUntil(f, 6000, () -> "inn".equals(f.scene)));
        assertEquals("room", f.room);
        assertTrue("붕대를 감는다", f.bandage);
        run(f, 1500);
        assertEquals("침대에서 잠", "sleep", f.hero.state);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-inn-room.png");
        assertTrue(f.describe().startsWith("여관에서 회복 중"));
        assertTrue(f.status().getBoolean("inn"));
        // 체력이 거의 찼다고 치고 빨리 감기 → 1층 식당에서 밥
        assertTrue(runUntil(f, 8000, () -> "rest".equals(f.seq != null ? f.seq.phase : "")));
        f.hero.hp = f.maxHp - 1;
        assertTrue(runUntil(f, 20000, () -> f.food != null && "eat".equals(f.seq != null ? f.seq.phase : "")));
        assertEquals("hall", f.room);
        run(f, 1200);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-inn-hall.png");
        assertEquals("여관 식당에서 밥 먹는 중", f.describe());
        assertTrue(runUntil(f, 15000, () -> "field".equals(f.scene)));
        assertFalse("다 나으면 붕대를 푼다", f.bandage);
        assertEquals(f.maxHp, Math.round(f.hero.hp));
        JSONObject took = f.take();
        assertEquals(1, took.getJSONObject("report").getInt("faints"));
        assertEquals("가져가면 기록은 비워짐", 0, f.take().getJSONObject("report").getInt("faints"));
    }

    @Test
    public void raidWalksToFortFightsBossAndReturns() throws Exception {
        Field f = field();
        run(f, 1500);
        long startAt = Field.wall() + 4000;
        f.setActivity(raid(startAt, 3000, 60));
        assertEquals("레이드로 걸어간다", "travel", f.scene);
        assertEquals("레이드 1단계로 가는 중", f.describe());
        run(f, 1000);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-travel.png");
        assertTrue(runUntil(f, 4000, () -> "dungeon".equals(f.scene)));
        assertTrue(f.place.boss);
        assertEquals("파티원도 함께", 2, f.allies.size());
        // 무대는 오른쪽 끝에 붙고, 용사는 첫 공격 전에 무대 왼쪽에서 들어온다
        assertEquals("오른쪽 끝", Field.W - 2, f.panel.x1(), 0.5);
        assertEquals(Field.dockRect(50).x0, f.panel.x0, 0.5);
        long early = startAt - Field.wall();
        assertTrue("첫 공격 " + early + "ms 전에 도착", early > 1500 && early <= (long) (Field.approachSec() * 1000) + 40);
        assertTrue("무대 왼쪽에서 시작", f.hero.x < f.place.spot - 100);
        for (Field.Ally a : f.allies) assertTrue("파티원도 왼쪽에서", a.x < f.place.spot - 60);
        // 0초(첫 공격)에는 보스 앞에 딱 와 있다 — 앱 던전 탭의 '이동'이 끝나는 때
        assertTrue(runUntil(f, 3000, () -> Field.wall() >= startAt));
        assertEquals("0초에 보스 앞", f.place.spot, f.hero.x, 1.5);
        assertTrue("보스 앞 자리", f.place.spot > f.panel.x0 + f.panel.w * 0.6f);
        run(f, 1200);
        for (Field.Ally a : f.allies) assertEquals("파티원도 자리에", a.tx, a.x, 1.0);
        run(f, 4800);
        float before = f.place.left;
        assertTrue("시간이 지나면 보스 체력이 준다", before < 3000);
        assertTrue(f.describe().startsWith("끈적끈적 왕슬라임 전투 중"));
        // 필드화면에서 보스를 누르면 "boss" → 앱이 공격으로 센다
        assertEquals("boss", f.tap(f.place.bossX, 10));
        f.event(new JSONObject().put("type", "bossExtra").put("key", "raid:" + startAt).put("extra", 500));
        run(f, 100);
        assertTrue("앱에서 때린 피해도 반영", f.place.left < before - 400);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-boss.png");
        save(render(f, FieldRenderer.WALLPAPER, 1080, 2400), "field-boss-wallpaper.png");
        assertTrue(runUntil(f, 60000, () -> f.place != null && f.place.dead));
        f.event(new JSONObject().put("type", "result").put("kind", "raid").put("win", true));
        f.setActivity(null);
        assertTrue(runUntil(f, 3000, () -> f.seq != null && "return".equals(f.seq.kind)));
        assertTrue(runUntil(f, 8000, () -> "field".equals(f.scene)));
        assertTrue("사냥터로 달려 돌아온다 (구름먼지)", f.seq == null || "dash".equals(f.seq.kind));
    }

    /** 레이드: 앱이 보낸 시각표대로 진짜로 맞고, 쓰러지면 전투가 끝날 때까지 누워 있다가 걸어서 돌아온다 */
    @Test
    public void raidHeroTakesRealDamageAndFalls() throws Exception {
        Field f = field();
        run(f, 500);
        long startAt = Field.wall() + 3000;
        int max = f.maxHp;
        JSONObject a = raid(startAt, 10_000_000, 10);
        a.put("wounds", new JSONArray()
                .put(new JSONArray().put(3).put(4).put(Math.round(max * 0.4f)).put(Math.round(max * 0.6f)))
                .put(new JSONArray().put(7).put(9).put(Math.round(max * 0.7f)).put(0)));
        a.put("fall", 9);
        f.setActivity(a);
        assertTrue(runUntil(f, 4000, () -> "dungeon".equals(f.scene)));
        assertEquals("가득 찬 체력으로 들어간다", max, f.hero.hp, 1);
        assertTrue(runUntil(f, 9000, () -> Field.wall() >= startAt + 4500));
        assertEquals("첫 공격 뒤 남은 체력", max * 0.6f, f.hero.hp, max * 0.08f);
        assertTrue(runUntil(f, 9000, () -> Field.wall() >= startAt + 9200));
        assertEquals("9초에 쓰러진다", "faint", f.hero.state);
        assertEquals(0, f.hero.hp, 0.01);
        assertEquals("레이드에서 쓰러졌다!", f.describe());
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-raid-fall.png");
        run(f, 5000);
        assertEquals("여관으로 가지 않고 끝까지 누워 있다", "dungeon", f.scene);
        assertEquals("faint", f.hero.state);
        f.event(new JSONObject().put("type", "result").put("kind", "raid").put("win", false));
        f.setActivity(null);
        assertTrue(runUntil(f, 3000, () -> f.seq != null && "return".equals(f.seq.kind)));
        assertTrue("일어나서 돌아간다", f.hero.hp > 0 && !"faint".equals(f.hero.state));
        assertTrue(runUntil(f, 8000, () -> "field".equals(f.scene)));
    }

    @Test
    public void bossAttacksAndUsesTwoSkillsOnSchedule() throws Exception {
        Field f = field();
        run(f, 500);
        long startAt = Field.wall() + 3000;
        f.setActivity(raid(startAt, 10_000_000, 10));
        assertTrue(runUntil(f, 4000, () -> "dungeon".equals(f.scene)));
        assertTrue(runUntil(f, 7000, () -> Field.wall() >= startAt + 3100));
        assertNotNull("3초: 보스 공격", f.place.move);
        assertTrue(!f.place.move.skill);
        Field.Pose pose = f.bossPose(f.place, (Field.wall() - startAt) / 1000f, new Field.Pose());
        assertEquals("공격 전에 움츠린다", "squash", pose.frame);
        float hp = f.hero.hp;
        run(f, 500);
        assertTrue("공격이 닿으면 용사 체력이 조금", f.hero.hp < hp);
        assertTrue(runUntil(f, 4000, () -> Field.wall() >= startAt + 7100));
        assertTrue("7초: 첫째 스킬", f.place.move != null && f.place.move.skill);
        assertEquals("점액 폭탄", f.place.move.def.name);
        boolean named = false;
        for (Field.Lbl l : f.labels) named |= "「점액 폭탄」".equals(l.text);
        assertTrue("스킬 이름이 뜬다", named);
        run(f, 800);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-boss-skill.png");
        // 체력이 낮으면 막아 낸다 (최대의 30% 아래로는 안 내려감)
        f.hero.hp = f.maxHp * 0.31f;
        assertTrue(runUntil(f, 4000, () -> Field.wall() >= startAt + 11_600));
        assertTrue("막기", f.hero.hp >= f.maxHp * Field.HP_FLOOR);
        boolean guard = false;
        for (Field.Txt t : f.texts) guard |= "GUARD".equals(t.text);
        assertTrue("GUARD 표시", guard);
        assertTrue(runUntil(f, 9000, () -> Field.wall() >= startAt + 19_100));
        assertEquals("19초: 둘째 스킬", "끈적 늪", f.place.move.def.name);
        run(f, 600);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-boss-skill2.png");
        // 이미 싸우는 중에 열면 보스 앞에서 바로 (용사도 파티원도)
        Field.reset();
        Field g = field();
        long started = Field.wall() - 20_000;
        g.setActivity(raid(started, 10_000_000, 10));
        assertEquals("dungeon", g.scene);
        assertEquals(g.place.spot, g.hero.x, 0.5);
        for (Field.Ally a : g.allies) assertEquals(a.tx, a.x, 0.5);
    }

    /* ── 보스 몸의 움직임 · 바라보는 방향 (boss-moves.js bossMotion 과 같은 식) ── */

    @Test
    public void bossMovesLikeTheAppAndFacesTheHero() throws Exception {
        JSONObject bp = new JSONObject(resource("raid-from-app.json")).getJSONObject("bossPoses");
        JSONArray moves = bp.getJSONArray("moves");
        Field.Move[] mv = new Field.Move[moves.length()];
        for (int i = 0; i < moves.length(); i++) {
            if (moves.isNull(i)) continue;
            JSONObject m = moves.getJSONObject(i);
            Field.Move x = new Field.Move();
            x.skill = m.getBoolean("skill");
            x.sec = m.getInt("sec");
            x.reach = (float) m.getDouble("reach");
            x.def = Field.parseSkill(m.getJSONObject("def"));
            mv[i] = x;
        }
        // 쉬는 동안 · 보스 17종의 공격 51가지의 몸 위치 · 모양이 앱(작업표시줄 필드)과 한 칸도 안 틀린다
        JSONArray samples = bp.getJSONArray("samples");
        assertTrue(samples.length() > 700);
        Field.Pose pose = new Field.Pose();
        int moved = 0;
        for (int i = 0; i < samples.length(); i++) {
            JSONArray s = samples.getJSONArray(i);
            Field.Move m = mv[s.getInt(0)];
            double t = s.getDouble(1);
            Field.bossMotion(t, m, s.getInt(2) == 1, new String[]{"", "walk", "glide", "fly"}[s.getInt(6)], pose);
            String at = (m == null ? "쉼" : "동작 " + s.getInt(0) + " " + m.def.name) + " t=" + t;
            assertEquals(at + " dx", s.getInt(3), pose.dx);
            assertEquals(at + " dy", s.getInt(4), pose.dy);
            assertEquals(at + " 모양", s.getString(5), pose.frame);
            if (pose.dx != 0 || pose.dy != 0) moved++;
        }
        assertTrue("보스가 움직인다 " + moved, moved > samples.length() / 3);
        // 공격 하나하나의 예고 · 폭발 그림도 앱과 같다 (그린 개수 · 자리 · 크기 · 진하기의 합)
        JSONArray draws = bp.getJSONArray("draws");
        assertTrue(draws.length() > 1000);
        for (int i = 0; i < draws.length(); i++) {
            JSONArray d = draws.getJSONArray(i);
            Field.Hit h = mv[d.getInt(0)].def.hits[d.getInt(1)];
            double[] sum = new double[6];
            BossFx.hit(new BossFx.Pen() {
                private void add(double... v) {
                    for (int q = 0; q < 6; q++) sum[q] += v[q];
                }

                @Override
                public void px(double x, double y, double w, double hh, int color, double al) {
                    add(1, x, y, w, hh, al);
                }

                @Override
                public void glow(double x, double y, double r, int color, double al) {
                    add(1, x, y, r, 0, al);
                }

                @Override
                public int tint(int n) {
                    return Color.WHITE;
                }
            }, h.kind, h.shape, 60, 130, 52, 2, 150, 30, d.getDouble(2), h.at, h.tele, d.getInt(1));
            for (int q = 0; q < 6; q++) assertEquals(h.kind + " " + h.shape + " mt=" + d.getDouble(2) + " #" + q, d.getDouble(3 + q), sum[q], 0.05 + Math.abs(sum[q]) * 1e-4);
        }

        // 레이드 무대: 그림은 오른쪽을 보지만 용사 쪽(왼쪽)을 보게 뒤집어 그린다 — 눈이 왼쪽에
        Field f = field();
        run(f, 500);
        long startAt = Field.wall() - 200;
        f.setActivity(raid(startAt, 10_000_000, 10));
        assertEquals("dungeon", f.scene);
        render(f, FieldRenderer.STRIP, 1080, 294);
        f.shots.clear();
        f.hitFx.clear();
        f.skillFx.clear();
        f.parts.clear();
        f.texts.clear();
        f.place.hurt = 0;
        // 0.2초: 쉬는 중, 제자리 · 기본 모양 (0.5초까지)
        Field.wallOffset += startAt + 200 - Field.wall();
        Field.Pose now = f.bossPose(f.place, (Field.wall() - startAt) / 1000f, new Field.Pose());
        assertEquals(0, now.dx);
        assertEquals(0, now.dy);
        assertEquals("idle", now.frame);
        assertTrue("용사는 보스 왼쪽", f.hero.x < f.place.bossX);
        assertEquals(-1, Field.bossFace(f.hero.x, f.place.bossX));
        Bitmap b = render(f, FieldRenderer.STRIP, 1080, 294);
        save(b, "field-boss-faces-hero.png");
        float k = Math.min(36, f.panel.h - 10) / 18f;
        int size = Math.round(18 * k);
        int bx = Math.round(f.place.bossX - 9 * k);
        int by = Field.H - 4 - size + Math.round(2 * k);
        // 슬라임 눈 (18칸 그림의 12 · 13줄): 오른쪽을 보는 그림이면 10 · 12칸, 뒤집으면 5 · 7칸
        for (int row = 12; row <= 13; row++) {
            for (int col : new int[]{5, 7}) assertTrue("눈은 왼쪽 " + col + "," + row, dark(bossPixel(b, bx, by, k, col, row)));
            for (int col : new int[]{10, 12}) assertFalse("오른쪽은 몸 " + col + "," + row, dark(bossPixel(b, bx, by, k, col, row)));
        }
        // 쉬는 동안 용사 쪽으로 깡충 다가오면 화살 · 스킬 · 누르기도 그 자리로 (1.8초: 6칸 앞)
        Field.wallOffset += startAt + 1800 - Field.wall();
        Field.Pose fwd = f.bossNow(f.place);
        assertEquals(-6, fwd.dx);
        assertEquals(f.place.bossX - 12, f.targetsNear(f.hero.x, 999)[0], 0.01);
        assertEquals(f.place.bossX - 12, f.bossFoe().x, 0.01);
        assertEquals("boss", f.tap(f.place.bossX - 6 - 20, 10));
    }

    /** 보스 그림 (col, row) 칸 가운데의 화면 색 (띠 1080×294: 배율 5, 세계는 아래 280px) */
    private static int bossPixel(Bitmap b, int bx, int by, float k, int col, int row) {
        return b.getPixel(Math.round((bx + (col + 0.5f) * k) * 5), Math.round(14 + (by + (row + 0.5f) * k) * 5));
    }

    private static boolean dark(int c) {
        return Color.red(c) + Color.green(c) + Color.blue(c) < 180;
    }

    /**
     * 던전 · 레이드 무대는 필드화면 끝까지 채운다: 세계(216×56)를 정수 배율로 키우면 남는 양옆 · 위(채팅 줄 뒤) 빈칸까지.
     * 가는 길은 용사 자리의 작은 칸에서 끝까지 커지고, 배경화면은 화면 전체, 화면 위 용사는 세계 안만 (다른 앱을 더 가리지 않게).
     */
    @Test
    public void dungeonStageFillsWholeFieldArea() throws Exception {
        Field f = field();
        run(f, 500);
        // 1080×269: 배율 4 → 세계(864×224)가 가운데 아래에 놓여 양옆 108px · 위 45px 가 남는 띠 (밀도 2.4 기기의 112dp)
        Bitmap fieldShot = render(f, FieldRenderer.STRIP, 1080, 269);
        long now = Field.wall();
        JSONObject a = new JSONObject();
        a.put("kind", "day").put("key", "day:" + now).put("name", "불꽃 동굴").put("gate", "cave");
        a.put("theme", new JSONObject().put("sky", new JSONArray().put("#2a0f14").put("#6b1d22")).put("ground", "#8a3a2a").put("accent", "#ff4d6d"));
        a.put("monster", "red").put("gems", new JSONArray().put("ruby"));
        a.put("arriveAt", now + 4000).put("startAt", now + 4000).put("endsAt", now + 60000);
        f.setActivity(a);
        assertEquals("travel", f.scene);
        FieldRenderer geo = new FieldRenderer(ctx, FieldRenderer.STRIP);
        geo.layout(0, 0, 1080, 269, 2.625f);
        // 가는 길: 출발 순간은 용사 자리의 작은 칸 그대로, 칸이 오른쪽 자리로 미끄러지는 동안 화면 끝까지 커진다
        assertEquals(0, f.travelGrow(), 0.001);
        Field.Panel e0 = geo.stageExtent(f.panel, f.travelGrow());
        assertEquals("출발 순간은 작은 칸", f.panel.x0, e0.x0, 0.5);
        assertEquals(f.panel.w, e0.w, 0.5);
        assertEquals(f.panel.h, e0.h, 0.5);
        run(f, 1400);
        assertEquals(1, f.travelGrow(), 0.001);
        Field.Panel e1 = geo.stageExtent(f.panel, f.travelGrow());
        assertTrue("길이 화면 왼쪽 끝까지 " + e1.x0, e1.x0 <= -27);
        assertTrue("오른쪽 끝까지 " + e1.x1(), e1.x1() >= Field.W + 27);
        assertTrue("세계 위 45px(채팅 줄 뒤)까지 " + (Field.H - e1.h), Field.H - e1.h <= -11);
        save(render(f, FieldRenderer.STRIP, 1080, 269), "field-travel-wide.png");
        assertTrue(runUntil(f, 6000, () -> "dungeon".equals(f.scene) && f.fade < 0.01f));
        Bitmap strip = render(f, FieldRenderer.STRIP, 1080, 269);
        save(strip, "field-dungeon-wide.png");
        int sky0 = 0xff2a0f14;
        assertEquals("왼쪽 위 빈칸(채팅 줄 뒤)도 무대", Integer.toHexString(sky0), Integer.toHexString(strip.getPixel(20, 36)));
        assertEquals("오른쪽 위 빈칸도 무대", Integer.toHexString(sky0), Integer.toHexString(strip.getPixel(1060, 36)));
        assertNotEquals("사냥터 하늘이 아님", fieldShot.getPixel(20, 36), strip.getPixel(20, 36));
        // 양옆 빈칸: 같은 높이면 좌우가 같은 무대 색 (사냥터 하늘 · 풀이 아님)
        int side = strip.getPixel(6, 200);
        assertEquals(Integer.toHexString(side), Integer.toHexString(strip.getPixel(1074, 200)));
        assertTrue("무대 아래쪽 붉은빛 " + Integer.toHexString(side), Color.red(side) > Color.blue(side) + 10);
        assertNotEquals(fieldShot.getPixel(6, 200), side);
        // 배율이 딱 맞는 띠(1080×294)도 위 빈칸까지
        Bitmap fit = render(f, FieldRenderer.STRIP, 1080, 294);
        save(fit, "field-day-dungeon.png");
        assertEquals(Integer.toHexString(sky0), Integer.toHexString(fit.getPixel(552, 4)));
        // 배경화면: 하늘 자리까지 무대, 땅 아래는 무대 바닥색
        Bitmap wall = render(f, FieldRenderer.WALLPAPER, 1080, 2400);
        save(wall, "field-dungeon-wallpaper.png");
        assertEquals("배경화면 위쪽도 무대", Integer.toHexString(sky0), Integer.toHexString(wall.getPixel(540, 600)));
        assertEquals("땅 아래는 무대 바닥", Integer.toHexString(FieldRenderer.mix(0xff8a3a2a, 0xff000000, 0.55f)), Integer.toHexString(wall.getPixel(540, 2300)));
        // 홈 위젯(용사 주변 72×32 도트)도 무대로 꽉 참
        Bitmap wf = Bitmap.createBitmap(72 * 4, 32 * 4, Bitmap.Config.ARGB_8888);
        FieldRenderer wr = new FieldRenderer(ctx, FieldRenderer.WIDGET);
        wr.camW = 72;
        wr.camH = 32;
        wr.widgetFrame(f, wf);
        assertEquals("위젯 위 끝도 불투명", 255, Color.alpha(wf.getPixel(2, 2)));
        assertEquals(255, Color.alpha(wf.getPixel(wf.getWidth() - 3, 2)));
        // 화면 위 용사: 세계 위 투명한 자리는 그대로 투명, 세계 안은 양옆 끝까지 무대
        FieldRenderer og = new FieldRenderer(ctx, FieldRenderer.OVERLAY);
        og.layout(0, 0, 1080, 368, 2.625f);
        Field.Panel eo = og.stageExtent(f.panel, 1);
        assertEquals("세계 왼쪽 끝", 0, eo.x0, 0.5);
        assertEquals("세계 오른쪽 끝", Field.W, eo.x1(), 0.5);
        assertEquals("세계 위 끝", Field.H, eo.h, 0.5);
        Bitmap over = render(f, FieldRenderer.OVERLAY, 1080, 368);
        save(over, "field-dungeon-overlay.png");
        assertEquals("세계 위는 투명", 0, Color.alpha(over.getPixel(540, 40)));
        assertEquals("세계 안은 끝까지 무대", Integer.toHexString(sky0), Integer.toHexString(over.getPixel(12, 115)));
    }

    @Test
    public void dayDungeonHuntsForGemsAndEndsByItself() throws Exception {
        Field f = field();
        run(f, 500);
        long now = Field.wall();
        JSONObject a = new JSONObject();
        a.put("kind", "day").put("key", "day:" + now).put("name", "불꽃 동굴").put("gate", "cave");
        a.put("theme", new JSONObject().put("sky", new JSONArray().put("#2a0f14").put("#6b1d22")).put("ground", "#8a3a2a").put("accent", "#ff4d6d"));
        a.put("monster", "red").put("gems", new JSONArray().put("ruby"));
        a.put("arriveAt", now + 4000).put("startAt", now + 4000).put("endsAt", now + 40000);
        // 보석은 정산과 같은 때에만 나온다 (앱이 dungeonDrops 로 계산해서 넘김)
        a.put("drops", new JSONArray().put(new JSONArray().put(now + 9000).put("ruby")).put(new JSONArray().put(now + 15000).put("ruby")));
        f.setActivity(a);
        assertTrue(runUntil(f, 6000, () -> "dungeon".equals(f.scene)));
        assertEquals("오른쪽 끝", Field.W - 2, f.panel.x1(), 0.5);
        assertTrue(runUntil(f, 6000, () -> Field.wall() >= now + 8900));
        assertTrue("정해진 때 전에는 보석이 안 나옴", f.gemFx.isEmpty());
        assertTrue(runUntil(f, 400, () -> !f.gemFx.isEmpty()));
        assertEquals("ruby", f.gemFx.get(0).key);
        boolean plus = false;
        for (Field.Txt t : f.texts) plus |= "+1".equals(t.text);
        assertTrue("+1 표시", plus);
        for (Field.Slime s : f.slimes) assertEquals("요일 던전 몬스터", "red", s.color);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-day-dungeon-hunt.png");
        assertEquals("불꽃 동굴에서 보석 사냥 중", f.describe());
        // 던전에서 잡은 슬라임 수는 앱(던전 탭 기록)으로
        assertTrue(runUntil(f, 20000, () -> f.rDgKills > 0));
        int dg = f.rDgKills;
        JSONObject rep = f.take().getJSONObject("report");
        assertEquals(dg, rep.getInt("dgKills"));
        assertTrue("던전 처치도 슬라임 처치", rep.getInt("kills") >= dg);
        assertEquals(0, f.rDgKills);
        // 앱을 안 열어도 시간이 다 되면 스스로 사냥터로
        assertTrue(runUntil(f, 50000, () -> "field".equals(f.scene)));
    }

    @Test
    public void innContinuesAfterAppRestart() throws Exception {
        Field f = field();
        f.startInn();
        assertTrue(runUntil(f, 3000, () -> "inn".equals(f.scene)));
        f.hero.hp = 20;
        f.save();
        Field.reset();
        Field.wallOffset += 10_000;  // 10초 뒤 다시 켬
        Field g = Field.get(ctx);
        assertTrue("다른 필드 객체", g != f);
        assertEquals("여관에서 이어서", "inn", g.scene);
        assertTrue("쉬는 동안 회복 (4%/초 × 10초)", g.hero.hp >= 20 + 140 * 0.04f * 9);
        assertEquals("장비도 그대로", "legendary", g.gear.optString("weapon"));
    }

    private String resource(String name) throws Exception {
        try (java.io.InputStream in = getClass().getClassLoader().getResourceAsStream(name)) {
            return new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        }
    }

    /** 앱(field-sync.js)이 실제로 만드는 레이드 JSON 을 필드가 그대로 알아듣는지 */
    @Test
    public void fieldUnderstandsWhatTheAppSends() throws Exception {
        JSONObject fx = new JSONObject(resource("raid-from-app.json"));
        Field f = Field.get(ctx);
        f.rCoins = 3;
        f.setup(fx.getJSONObject("setup"));
        assertEquals("앱이 아직 받아 가지 않은 동전만큼 덜 남음", 57, f.coinsLeft);
        f.advance(up);
        JSONObject a = fx.getJSONObject("activity");
        long start = Field.wall() + 4000;
        a.put("startAt", start).put("arriveAt", start);
        f.setActivity(a);
        assertEquals("travel", f.scene);
        assertTrue(runUntil(f, 6000, () -> "dungeon".equals(f.scene)));
        assertEquals(60, f.place.perSec.length);
        assertEquals(60, f.place.top2.length);
        assertEquals(60, f.place.topMine.length);
        assertEquals("파티원 셋", 3, f.allies.size());
        assertEquals("staff", f.allies.get(0).gear.optString("weaponType"));
        assertEquals("무기 계열", "bow", f.allies.get(1).wt);
        assertEquals("sword", f.allies.get(2).wt);
        // 직업 전투 방식: 2차 거너 (원거리 사격 · 자동 시전 2개 · 공격 속도 패시브)
        JSONObject su = fx.getJSONObject("setup");
        assertEquals("ranged", f.attack.kind);
        assertEquals("bullet", f.attack.proj);
        assertEquals(52, f.attack.range, 0.01);
        assertFalse("원거리는 밀쳐내지 못함", f.attack.knock);
        assertEquals(su.getJSONObject("passive").getDouble("aspd"), f.aspd, 1e-6);
        assertEquals(2, f.autos.size());
        assertEquals(su.getJSONArray("autos").getJSONObject(0).getString("name"), f.autos.get(0).name);
        assertEquals("무기 계열 4가지", 4, f.attacks.size());
        assertTrue("사거리: 전사 < 마법사 < 거너 < 궁수", f.attacks.get("sword").range < f.attacks.get("staff").range
                && f.attacks.get("staff").range < f.attacks.get("gun").range && f.attacks.get("gun").range < f.attacks.get("bow").range);
        // 보스전 자동 시전 시각표 (나 · 파티원 셋)
        JSONArray casts = a.getJSONArray("casts");
        assertEquals(casts.length(), f.place.casts.length);
        assertEquals(casts.getJSONArray(1).getInt(1), f.place.casts[1].who);
        assertEquals(casts.getJSONArray(1).getString(3), f.place.casts[1].job);
        assertEquals(a.getJSONObject("castSkills").length(), f.place.castSkills.size());
        // 원거리 용사는 사거리만큼 뒤에, 전사 파티원은 보스 앞, 원거리 파티원은 뒤에
        assertEquals("거너 자리", f.place.bossX - 30 - 19, f.place.spot, 0.5);
        assertTrue("전사 파티원이 가장 앞", f.allies.get(2).tx > f.allies.get(0).tx && f.allies.get(2).tx > f.allies.get(1).tx);
        assertTrue("궁수 파티원이 가장 뒤", f.allies.get(1).tx < f.allies.get(0).tx);
        assertEquals("보스 공격 셋 (스킬 둘 + 기본 공격)", 3, f.place.skills.length);
        assertEquals("점액 폭탄", f.place.skills[0].name);
        assertEquals("orb", f.place.skills[0].hits[0].kind);
        assertEquals(3, f.place.skills[0].hits.length);
        assertEquals(0xff6fdc8c, f.place.skills[0].color);
        assertEquals("pool", f.place.skills[1].hits[0].kind);
        assertEquals("기본 공격은 이름표 없이", "", f.place.skills[2].name);
        JSONArray moves = fx.getJSONArray("moves");
        for (int sec = 0; sec < moves.length(); sec++) assertEquals("보스 동작 시간표 " + sec + "초 (boss-moves.js 와 같음)", moves.getInt(sec), Field.moveAt(sec));
        run(f, 2_500);
        float t = (Field.wall() - start) / 1000f;
        int k = (int) Math.floor(t);
        double done = 0;
        for (int i = 0; i < k; i++) done += f.place.perSec[i];
        done += f.place.perSec[k] * (t - k);
        assertEquals("보스 체력 = 체력 - 초당 피해 합 (앱의 던전 탭과 같은 계산)", f.place.hp - done, f.place.left, 2.0);
        f.event(new JSONObject().put("type", "bossExtra").put("key", a.getString("key")).put("extra", 1000));
        run(f, 33);
        assertTrue("던전 탭의 터치 · 필살기 피해", f.place.left < f.place.hp - done - 990);
    }

    @Test
    public void tapsReachSlimesAndHero() throws Exception {
        Field f = field();
        assertTrue(runUntil(f, 15000, () -> {
            for (Field.Slime s : f.slimes) if (s.entered && !s.dead) return true;
            return false;
        }));
        Field.Slime target = null;
        for (Field.Slime s : f.slimes) if (s.entered && !s.dead) target = s;
        float hp = target.hp;
        assertEquals("slime", f.tap(target.x, target.y + 4));
        assertTrue(target.hp < hp || target.dead);
        f.slimes.clear();
        assertEquals("hero", f.tap(f.hero.x, f.hero.y + 8));
        assertEquals("", f.tap(-50, 50));
    }

    // ── 위젯 ───────────────────────────────

    @Test
    public void heroWidgetShowsTheSameFieldMoving() throws Exception {
        Field f = field();
        ShadowAppWidgetManager sm = Shadows.shadowOf(AppWidgetManager.getInstance(ctx));
        int id = sm.createWidget(HeroWidgetProvider.class, R.layout.widget_hero);
        WidgetFrames.forgetWidgets();
        // 홈 화면(배경화면)이 보이는 동안: 0.15초마다 찍고 1.8초마다 위젯을 새 장면으로
        for (int i = 0; i < 160; i++) {
            run(f, 33);
            WidgetFrames.tick(ctx, f, up, true);
        }
        View v = sm.getViewFor(id);
        assertEquals("용사  Lv.7", ((TextView) v.findViewById(R.id.wh_name)).getText().toString());
        // 홈 위젯은 현재 상태(describe) 뒤에 오늘 남은 광고 보상 횟수를 붙여 보여 준다
        assertEquals(f.describe() + "  ·  광고 0/7", ((TextView) v.findViewById(R.id.wh_gold)).getText().toString());
        Bitmap first = ((BitmapDrawable) ((ImageView) v.findViewById(R.id.wh_f0)).getDrawable()).getBitmap();
        assertEquals(WidgetFrames.CAM_W * WidgetFrames.scale(ctx), first.getWidth());
        int changes = 0;
        Bitmap prev = first;
        for (int i = 1; i < 12; i++) {
            Bitmap fr = ((BitmapDrawable) ((ImageView) v.findViewById(HeroWidgetProvider.FRAME_IDS[i])).getDrawable()).getBitmap();
            if (!fr.sameAs(prev)) changes++;
            prev = fr;
        }
        assertTrue("12장이 실제로 움직인 장면 (바뀐 장 " + changes + ")", changes >= 2);
        int w = first.getWidth();
        int h = first.getHeight();
        Bitmap sheet = Bitmap.createBitmap(w * 6, h * 2, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(sheet);
        cv.drawColor(Color.parseColor("#191626"));
        for (int i = 0; i < 12; i++) {
            Bitmap fr = ((BitmapDrawable) ((ImageView) v.findViewById(HeroWidgetProvider.FRAME_IDS[i])).getDrawable()).getBitmap();
            cv.drawBitmap(fr, (i % 6) * w, (i / 6) * h, null);
        }
        save(sheet, "widget-field-frames.png");
    }

    @Test
    public void widgetCheckQueuesPendingAndFlipsItem() throws Exception {
        Intent i = new Intent(ctx, WidgetActionReceiver.class).setAction(WidgetActionReceiver.ACTION_TOGGLE)
                .putExtra("k", "daily").putExtra("id", "d1").putExtra("day", "2026-11-27");
        new WidgetActionReceiver().onReceive(ctx, i);
        JSONObject snap = Store.snapshot(ctx);
        assertTrue(snap.getJSONArray("items").getJSONObject(0).getBoolean("done"));
        assertEquals(2, snap.getInt("done"));
        JSONArray pending = Store.pending(ctx);
        assertEquals(1, pending.length());
        assertTrue(pending.getJSONObject(0).getBoolean("done"));
        new WidgetActionReceiver().onReceive(ctx, i);
        assertEquals(1, Store.pending(ctx).length());
        assertTrue(!Store.pending(ctx).getJSONObject(0).getBoolean("done"));
        assertEquals(1, Store.snapshot(ctx).getInt("done"));
    }

    @Test
    public void questWidgetInflatesWithItems() {
        FrameLayout parent = new FrameLayout(ctx);
        View v = QuestWidgetProvider.build(ctx, 7).apply(ctx, parent);
        assertEquals("점심 식사", ((TextView) v.findViewById(R.id.wq_title0)).getText().toString());
        assertEquals("11월 27일 (금)", ((TextView) v.findViewById(R.id.wq_date)).getText().toString());
        assertEquals("1 / 5", ((TextView) v.findViewById(R.id.wq_progress)).getText().toString());
        assertEquals(View.GONE, v.findViewById(R.id.wq_row3).getVisibility());
    }

    @Test
    public void questWidgetWearsCalendarDeco() throws Exception {
        // 상점 › 꾸미기: 글색 · 싸인펜이 남은 임무 제목에 입혀지고, 끝낸 임무는 흐린 색 그대로
        JSONObject snap = new JSONObject(SNAP);
        snap.put("deco", new JSONObject().put("tx", "#8fbaff").put("mk", "#8cffe14d"));
        Store.saveSnapshot(ctx, snap);
        FrameLayout parent = new FrameLayout(ctx);
        View v = QuestWidgetProvider.build(ctx, 7).apply(ctx, parent);
        TextView t0 = v.findViewById(R.id.wq_title0);
        assertEquals("점심 식사", t0.getText().toString());
        assertEquals(Color.parseColor("#8fbaff"), t0.getCurrentTextColor());
        Spanned s0 = (Spanned) t0.getText();
        BackgroundColorSpan[] mk = s0.getSpans(0, s0.length(), BackgroundColorSpan.class);
        assertEquals(1, mk.length);
        assertEquals(Color.parseColor("#8cffe14d"), mk[0].getBackgroundColor());
        assertEquals(0, s0.getSpanStart(mk[0]));
        assertEquals(s0.length(), s0.getSpanEnd(mk[0]));
        Bitmap shot = drawWidget(v);
        TextView t2 = v.findViewById(R.id.wq_title2);
        assertEquals(Color.parseColor("#7d7796"), t2.getCurrentTextColor());
        assertFalse(t2.getText() instanceof Spanned && ((Spanned) t2.getText()).getSpans(0, t2.length(), BackgroundColorSpan.class).length > 0);

        // 무지개: 공백을 뺀 글자마다 차례로 → 「분기 보고서 제출」 7글자에 6색이 처음부터 끝까지
        snap.put("deco", new JSONObject().put("tx", "#ffd76b")
                .put("grad", new JSONArray("[\"#ff8f8f\",\"#ffb870\",\"#ffe46b\",\"#8fe39a\",\"#8fbaff\",\"#c9a2ff\"]")));
        Store.saveSnapshot(ctx, snap);
        v = QuestWidgetProvider.build(ctx, 7).apply(ctx, parent);
        Spanned r = (Spanned) ((TextView) v.findViewById(R.id.wq_title1)).getText();
        assertEquals("분기 보고서 제출", r.toString());
        ForegroundColorSpan[] fg = r.getSpans(0, r.length(), ForegroundColorSpan.class);
        assertEquals(7, fg.length);
        java.util.Arrays.sort(fg, (a, b) -> r.getSpanStart(a) - r.getSpanStart(b));
        assertEquals(Color.parseColor("#ff8f8f"), fg[0].getForegroundColor());
        assertEquals(Color.parseColor("#ffb870"), fg[2].getForegroundColor());
        assertEquals(Color.parseColor("#c9a2ff"), fg[6].getForegroundColor());
        for (ForegroundColorSpan f : fg) assertFalse(Character.isWhitespace(r.charAt(r.getSpanStart(f))));
        assertEquals(0, r.getSpans(0, r.length(), BackgroundColorSpan.class).length);
        Bitmap shot2 = drawWidget(v);
        Bitmap pair = Bitmap.createBitmap(shot.getWidth() * 2 + 16, shot.getHeight(), Bitmap.Config.ARGB_8888);
        Canvas pc = new Canvas(pair);
        pc.drawColor(Color.WHITE);
        pc.drawBitmap(shot, 0, 0, null);
        pc.drawBitmap(shot2, shot.getWidth() + 16, 0, null);
        save(pair, "widget-quests-deco.png");

        // 틀린 색 글자 · 꾸미기 없음 → 기본 글색, 무늬 없음
        snap.put("deco", new JSONObject().put("tx", "nope").put("mk", "#zz"));
        Store.saveSnapshot(ctx, snap);
        v = QuestWidgetProvider.build(ctx, 7).apply(ctx, parent);
        TextView plain = v.findViewById(R.id.wq_title0);
        assertEquals(Color.parseColor("#ece9f5"), plain.getCurrentTextColor());
        assertFalse(plain.getText() instanceof Spanned);
    }

    /** 위젯 크기(약 250 × 150dp)로 펼쳐 그린다 (눈으로 보는 확인용) */
    private static Bitmap drawWidget(View v) {
        float d = v.getResources().getDisplayMetrics().density;
        int w = Math.round(280 * d), h = Math.round(170 * d);
        v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, w, h);
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        v.draw(new Canvas(b));
        return b;
    }

    @Test
    public void widgetsWorkBeforeFirstAppLaunch() {
        // 아직 언어를 고른 적이 없으면 기기 언어를 따른다
        java.util.Locale before = java.util.Locale.getDefault();
        try {
            for (boolean ko : new boolean[]{true, false}) {
                java.util.Locale.setDefault(ko ? java.util.Locale.KOREA : java.util.Locale.US);
                Store.prefs(ctx).edit().clear().commit();
                Field.reset();
                FrameLayout parent = new FrameLayout(ctx);
                View v = QuestWidgetProvider.build(ctx, 1).apply(ctx, parent);
                assertEquals(View.VISIBLE, v.findViewById(R.id.wq_empty).getVisibility());
                View h = HeroWidgetProvider.build(ctx, 1).apply(ctx, parent);
                assertEquals(ko ? "앱을 열어 모험을 시작하세요" : "Open the app to start your adventure", ((TextView) h.findViewById(R.id.wh_gold)).getText().toString());
            }
        } finally {
            java.util.Locale.setDefault(before);
        }
    }

    @Test
    public void nativeTextFollowsTheChosenLanguage() {
        Store.prefs(ctx).edit().putString(Lang.PREF, "en").commit();
        Lang.load(ctx);
        try {
            assertEquals("Sun", Lang.wd(0));
            assertEquals("Hunting slimes", Lang.t("사냥터에서 슬라임 사냥 중"));
            assertEquals("", Field.josaRo("던전"));
        } finally {
            Store.prefs(ctx).edit().putString(Lang.PREF, "ko").commit();
            Lang.load(ctx);
        }
        assertEquals("일", Lang.wd(0));
        assertEquals("으로", Field.josaRo("던전"));
    }

    @Test
    public void oldVersionSnapshotStillDressesTheHero() {
        // 예전 버전(필드 정보 없음)에서 올라와도 위젯 요약의 장비 · 레벨로 용사를 그린다
        Field f = Field.get(ctx);
        assertEquals("legendary", f.gear.optString("weapon"));
        assertEquals(140, f.maxHp);
        assertEquals(7, f.level);
    }

    // ── 화면 위 용사 ───────────────────────────────

    private static ServiceController<HeroOverlayService> startOverlay() {
        ShadowSettings.setCanDrawOverlays(true);
        return Robolectric.buildService(HeroOverlayService.class).create().startCommand(0, 1);
    }

    private static void idle(long ms) {
        Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms));
    }

    private static void layOut(View v, WindowManager.LayoutParams lp) {
        if (v.getWidth() > 0) return;
        int w = v.getResources().getDisplayMetrics().widthPixels;
        v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(lp.height, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, w, lp.height);
    }

    private static Bitmap frame(View v) {
        Bitmap b = Bitmap.createBitmap(v.getWidth(), v.getHeight(), Bitmap.Config.ARGB_8888);
        v.draw(new Canvas(b));
        return b;
    }

    @Test
    public void overlayServiceRunsWithPermission() {
        ServiceController<HeroOverlayService> sc = startOverlay();
        assertTrue(HeroOverlayService.isRunning());
        assertNotNull(Shadows.shadowOf(sc.get()).getLastForegroundNotification());
        assertTrue("같은 필드를 그린다", sc.get().view.field == Field.get(ctx));
        sc.destroy();
        assertFalse(HeroOverlayService.isRunning());
    }

    @Test
    public void overlayServiceRefusesWithoutPermission() {
        ShadowSettings.setCanDrawOverlays(false);
        ServiceController<HeroOverlayService> sc = Robolectric.buildService(HeroOverlayService.class).create().startCommand(0, 1);
        assertFalse(HeroOverlayService.isRunning());
        sc.destroy();
    }

    @Test
    @Config(qualifiers = "w360dp-h800dp-xxhdpi")
    public void overlayWindowFloatsAboveOtherAppsAndLetsTouchesThrough() {
        ServiceController<HeroOverlayService> sc = startOverlay();
        HeroOverlayService svc = sc.get();
        WindowManager.LayoutParams lp = svc.params;
        assertNotNull(lp);
        assertEquals(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, lp.type);
        assertTrue((lp.flags & WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE) != 0);
        assertTrue((lp.flags & WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE) != 0);
        assertTrue(lp.alpha <= 0.8f);
        assertEquals(PixelFormat.TRANSLUCENT, lp.format);
        assertEquals(Gravity.BOTTOM, lp.gravity & Gravity.VERTICAL_GRAVITY_MASK);
        assertEquals(ViewGroup.LayoutParams.MATCH_PARENT, lp.width);
        assertEquals(420, lp.height);
        int nav = ctx.getResources().getIdentifier("navigation_bar_height", "dimen", "android");
        assertEquals(ctx.getResources().getDimensionPixelSize(nav), lp.y);
        View v = svc.view;
        ShadowWindowManagerImpl wm = Shadow.extract(svc.getSystemService(Context.WINDOW_SERVICE));
        assertTrue(wm.getViews().contains(v));
        sc.destroy();
        assertFalse(wm.getViews().contains(v));
    }

    @Test
    public void overlayMovesTheFieldAndRestsWhenScreenOff() {
        ServiceController<HeroOverlayService> sc = startOverlay();
        HeroOverlayService svc = sc.get();
        idle(100);
        HeroOverlayService.OverlayView v = svc.view;
        layOut(v, svc.params);
        frame(v);
        float t0 = Field.get(ctx).time;
        for (int i = 0; i < 30; i++) {
            ShadowSystemClock.advanceBy(Duration.ofMillis(50));
            frame(v);
        }
        assertTrue("화면 위 용사가 필드 시간을 흘린다", Field.get(ctx).time > t0 + 1f);
        assertTrue(v.isAnimating());
        ctx.sendBroadcast(new Intent(Intent.ACTION_SCREEN_OFF));
        idle(0);
        assertFalse("화면이 꺼지면 멈춤", v.isAnimating());
        ctx.sendBroadcast(new Intent(Intent.ACTION_SCREEN_ON));
        idle(0);
        assertTrue("화면이 켜지면 다시", v.isAnimating());
        sc.destroy();
    }

    @Test
    public void overlayHidesWhileAppOrWallpaperShowsTheField() {
        ServiceController<HeroOverlayService> sc = startOverlay();
        HeroOverlayService.OverlayView v = sc.get().view;
        idle(500);
        assertEquals(View.VISIBLE, v.getVisibility());
        Field.appShowing = true;
        idle(500);
        assertEquals("앱 필드화면이 보이면 숨음 (필드화면은 하나)", View.INVISIBLE, v.getVisibility());
        assertFalse(v.isAnimating());
        Field.appShowing = false;
        idle(500);
        assertEquals(View.VISIBLE, v.getVisibility());
        Field.wallpaperShowing.incrementAndGet();
        idle(500);
        assertEquals("라이브 배경화면이 보이면 숨음", View.INVISIBLE, v.getVisibility());
        Field.wallpaperShowing.decrementAndGet();
        idle(500);
        assertEquals(View.VISIBLE, v.getVisibility());
        sc.destroy();
    }

    @Test
    public void overlayNotificationHideButtonTurnsItOff() {
        ShadowSettings.setCanDrawOverlays(true);
        HeroOverlayService.start(ctx);
        assertEquals("1", Store.prefs(ctx).getString(HeroOverlayService.PREF_ON, null));
        Intent started = Shadows.shadowOf((Application) ctx).getNextStartedService();
        assertNotNull(started);
        ServiceController<HeroOverlayService> sc = Robolectric.buildService(HeroOverlayService.class, started).create().startCommand(0, 1);
        HeroOverlayService svc = sc.get();
        Notification n = Shadows.shadowOf(svc).getLastForegroundNotification();
        assertNotNull(n);
        assertTrue((n.flags & Notification.FLAG_ONGOING_EVENT) != 0);
        NotificationChannel ch = svc.getSystemService(NotificationManager.class).getNotificationChannel(n.getChannelId());
        assertEquals(NotificationManager.IMPORTANCE_LOW, ch.getImportance());
        ShadowPendingIntent pi = Shadows.shadowOf(n.actions[0].actionIntent);
        Intent hide = pi.getSavedIntent();
        assertEquals(HeroOverlayService.ACTION_STOP, hide.getAction());
        sc.withIntent(hide).startCommand(0, 2);
        assertTrue(Shadows.shadowOf(svc).isStoppedBySelf());
        assertEquals("0", Store.prefs(ctx).getString(HeroOverlayService.PREF_ON, null));
        sc.destroy();
        HeroOverlayService.stop(ctx);
        assertNotNull(Shadows.shadowOf((Application) ctx).getNextStoppedService());
    }

    /** 다른 앱(일반 목록 화면) 모양 */
    private static Bitmap fakeApp(int w, int h, float d, int nav) {
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        c.drawColor(Color.parseColor("#f1f3f5"));
        float status = 28 * d;
        float bar = 56 * d;
        p.setColor(Color.parseColor("#3b5bdb"));
        c.drawRect(0, 0, w, status + bar, p);
        int[] accents = {0xffff8787, 0xff69db7c, 0xff74c0fc, 0xffffd43b, 0xffb197fc, 0xff63e6be};
        float y = status + bar + 12 * d;
        for (int i = 0; y < h - nav; i++, y += 96 * d) {
            p.setColor(Color.WHITE);
            c.drawRoundRect(new RectF(12 * d, y, w - 12 * d, y + 84 * d), 14 * d, 14 * d, p);
            p.setColor(accents[i % accents.length]);
            c.drawCircle(42 * d, y + 42 * d, 20 * d, p);
            p.setColor(0xff343a40);
            c.drawRoundRect(new RectF(74 * d, y + 22 * d, (150 + (i * 37) % 110) * d, y + 34 * d), 6 * d, 6 * d, p);
            p.setColor(0xffadb5bd);
            c.drawRoundRect(new RectF(74 * d, y + 46 * d, w - (40 + (i * 23) % 80) * d, y + 56 * d), 5 * d, 5 * d, p);
        }
        p.setColor(Color.parseColor("#f8f9fa"));
        c.drawRect(0, h - nav, w, h, p);
        return b;
    }

    @Test
    @Config(qualifiers = "w360dp-h800dp-xhdpi")
    public void overlayOverAnotherApp() throws Exception {
        ServiceController<HeroOverlayService> sc = startOverlay();
        HeroOverlayService svc = sc.get();
        idle(100);
        HeroOverlayService.OverlayView v = svc.view;
        WindowManager.LayoutParams lp = svc.params;
        layOut(v, lp);
        int w = ctx.getResources().getDisplayMetrics().widthPixels;
        int h = ctx.getResources().getDisplayMetrics().heightPixels;
        float d = ctx.getResources().getDisplayMetrics().density;
        Bitmap app = fakeApp(w, h, d, lp.y);
        int top = h - lp.y - lp.height;
        Paint win = new Paint();
        win.setAlpha(Math.round(lp.alpha * 255));
        Bitmap shot = null;
        for (int f = 0; f < 60; f++) {
            if (f == 30) Field.get(ctx).event(new JSONObject().put("type", "reward").put("xp", 20).put("gold", 8));
            ShadowSystemClock.advanceBy(Duration.ofMillis(50));
            Bitmap strip = frame(v);
            shot = app.copy(Bitmap.Config.ARGB_8888, true);
            new Canvas(shot).drawBitmap(strip, 0, top, win);
        }
        assertEquals("띠 위쪽 앱 화면은 그대로", app.getPixel(w / 2, top / 2), shot.getPixel(w / 2, top / 2));
        int changed = 0;
        for (int y = top; y < top + lp.height; y += 2) {
            for (int x = 0; x < w; x += 2) if (shot.getPixel(x, y) != app.getPixel(x, y)) changed++;
        }
        assertTrue("용사 · 슬라임이 앱 화면 위에 보여야 함", changed > 100);
        save(shot, "overlay-over-app.png");
        sc.destroy();
    }

    // ── 앱 안 필드화면 ───────────────────────────────

    @Test
    public void appFieldViewSitsExactlyInTheStrip() throws Exception {
        Field.get(ctx).setup(new JSONObject(SETUP));
        // 앱 화면처럼: 부모(웹 화면이 들어 있는 곳) 맨 뒤에 필드 뷰
        FrameLayout parent = new FrameLayout(ctx);
        FieldView fv = new FieldView(ctx);
        parent.addView(fv, 0, new ViewGroup.MarginLayoutParams(0, 0));
        int w = 1080;
        int h = 2400;
        Runnable layout = () -> {
            parent.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
            parent.layout(0, 0, w, h);
        };
        layout.run();
        assertFalse("자리를 알기 전에는 그리지 않음", fv.isShowing());
        fv.place(0, 1900, 1080, 294, 0xff17151f);
        layout.run();
        assertEquals("띠 자리에 딱 맞게", 1900, fv.getTop());
        assertEquals(294, fv.getHeight());
        assertEquals(1080, fv.getWidth());
        assertTrue(fv.isShowing());
        Bitmap b = null;
        for (int i = 0; i < 40; i++) {
            ShadowSystemClock.advanceBy(Duration.ofMillis(50));
            b = frame(parent);
        }
        assertEquals("필드화면 밖은 앱 바탕색", 0xff17151f, b.getPixel(500, 500));
        assertNotEquals("필드화면 안은 필드(하늘 · 풀밭)", 0xff17151f, b.getPixel(500, 1900 + 290));
        // 다른 앱처럼 그려진 필드와 픽셀까지 같음 (같은 필드 · 같은 그림)
        Bitmap alone = render(Field.get(ctx), FieldRenderer.STRIP, 1080, 294);
        assertTrue("앱 필드화면 = 같은 필드 그림", Bitmap.createBitmap(b, 0, 1900, 1080, 294).sameAs(alone));
        // 필드화면을 누르면 같은 필드에 닿는다 (용사 위치)
        Field f = Field.get(ctx);
        f.slimes.clear();
        FieldRenderer r = fv.renderer();
        float hx = r.ox + f.hero.x * r.S;
        float hy = r.groundY() - 8 * r.S;
        assertEquals("hero", fv.tap(hx, hy));
        save(Bitmap.createBitmap(b, 0, 1800, 1080, 600), "app-field-view.png");
        // 밝은 테마로 바뀌면 바탕색도
        fv.place(0, 1900, 1080, 294, 0xfff6f2e7);
        layout.run();
        assertEquals(0xfff6f2e7, frame(parent).getPixel(500, 500));
    }

    /** FIELD_FRAMES 가 있으면 한 장면씩 저장 (움짤 제작용): 사냥 → 쓰러짐 → 여관 → 식당 → 사냥터 → 레이드 → 복귀 */
    @Test
    public void exportFieldStory() throws Exception {
        if (System.getenv("FIELD_FRAMES") == null) return;
        Field f = field();
        FieldRenderer strip = new FieldRenderer(ctx, FieldRenderer.STRIP);
        strip.layout(0, 0, 1080, 294, 2.625f);
        FieldRenderer wall = new FieldRenderer(ctx, FieldRenderer.WALLPAPER);
        wall.layout(0, 0, 1080, 2400, 2.625f);
        FieldRenderer over = new FieldRenderer(ctx, FieldRenderer.OVERLAY);
        over.layout(0, 0, 1080, 385, 2.625f);
        FieldRenderer wid = new FieldRenderer(ctx, FieldRenderer.WIDGET);
        wid.camW = WidgetFrames.CAM_W;
        wid.camH = WidgetFrames.CAM_H;
        wid.density = 2.625f;
        Bitmap sb = Bitmap.createBitmap(1080, 294, Bitmap.Config.ARGB_8888);
        Bitmap wb = Bitmap.createBitmap(1080, 2400, Bitmap.Config.ARGB_8888);
        Bitmap ob = Bitmap.createBitmap(1080, 385, Bitmap.Config.ARGB_8888);
        Bitmap gb = Bitmap.createBitmap(WidgetFrames.CAM_W * 4, WidgetFrames.CAM_H * 4, Bitmap.Config.ARGB_8888);
        int[] n = {0};
        Runnable shot = () -> {
            try {
                sb.eraseColor(0);
                strip.draw(new Canvas(sb), f);
                wb.eraseColor(0);
                wall.draw(new Canvas(wb), f);
                ob.eraseColor(0);
                over.draw(new Canvas(ob), f);
                wid.widgetFrame(f, gb);
                String k = String.format(Locale.ROOT, "%04d", n[0]++);
                save(sb, "field-frames/strip/f" + k + ".png");
                save(Bitmap.createScaledBitmap(wb, 540, 1200, false), "field-frames/wall/f" + k + ".png");
                save(ob, "field-frames/overlay/f" + k + ".png");
                save(gb, "field-frames/widget/f" + k + ".png");
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        };
        java.util.function.LongConsumer film = (ms) -> {
            for (long t = 0; t < ms; t += 100) {
                run(f, 100);
                shot.run();
            }
        };
        film.accept(6000);
        f.event(new JSONObject().put("type", "reward").put("xp", 30).put("gold", 12)
                .put("item", new JSONObject().put("slot", "weapon").put("rarity", "epic").put("name", "별빛 검")));
        film.accept(5000);
        Field.Slime s = new Field.Slime();
        s.atk = 9999;
        s.x = f.hero.x + 4;
        s.face = -1;
        s.kind = "normal";
        s.color = "purple";
        f.hitHero(s);
        film.accept(9000);
        f.hero.hp = f.maxHp - 2;
        film.accept(24000);
        long startAt = Field.wall() + 4000;
        f.setActivity(raid(startAt, 2400, 70));
        film.accept(16000);
        f.event(new JSONObject().put("type", "bossExtra").put("key", "raid:" + startAt).put("extra", 1600));
        film.accept(9000);
        f.event(new JSONObject().put("type", "result").put("kind", "raid").put("win", true));
        f.setActivity(null);
        film.accept(7000);
    }

    // ── 직업 전투: 원거리 공격 · 자동 시전 스킬 · 패시브 (battle.js 와 같은 규칙) ───────────────────────────────

    /** 테스트용 슬라임 (잘 안 죽고, 새 슬라임은 안 나오게) */
    private static Field.Slime dummy(Field f, float x, float hp) {
        f.spawnMaxAlive = 0;
        Field.Slime s = new Field.Slime();
        s.x = x;
        s.size = 1;
        s.hp = hp;
        s.maxHp = hp;
        s.atk = 1;
        s.def = 0;
        s.kind = "normal";
        s.color = "green";
        s.entered = true;
        s.face = x > f.hero.x ? -1 : 1;
        s.hopT = 0.6f;
        s.uid = ++f.mobUid;
        f.slimes.add(s);
        return s;
    }

    private JSONObject setupWith(String extra) throws Exception {
        JSONObject o = new JSONObject(SETUP);
        JSONObject x = new JSONObject(extra);
        java.util.Iterator<String> k = x.keys();
        while (k.hasNext()) {
            String key = k.next();
            o.put(key, x.get(key));
        }
        return o;
    }

    private JSONObject skillsFromApp() throws Exception {
        return new JSONObject(resource("skills-from-app.json"));
    }

    private JSONObject autoOf(String job) throws Exception {
        JSONArray autos = skillsFromApp().getJSONArray("autos");
        for (int i = 0; i < autos.length(); i++) if (job.equals(autos.getJSONObject(i).getString("job"))) return autos.getJSONObject(i);
        throw new AssertionError(job);
    }

    /** 그린 횟수만 세는 그리기 도구 */
    private static final class CountPainter extends SkillFx.Painter {
        int px;
        int glow;

        @Override
        int H() { return Field.H; }

        @Override
        void px(float x, float y, float w, float h, int color, float a) { if (a > 0.01f) px++; }

        @Override
        void glow(float x, float y, float r, int color, float a) { if (a > 0.01f && r > 0) glow++; }
    }

    /** 스킬 점검용 세계 (필드 · 보스전과 같은 닿는 폭): 적 둘이 용사 쪽으로 걸어온다, 보스전은 보스 하나 */
    private static final class TestWorld implements SkillFx.World {
        final boolean boss;
        final float[] xs;
        final float[] hp;
        int hits;

        TestWorld(boolean boss, float t0) {
            this.boss = boss;
            xs = boss ? new float[]{t0} : new float[]{t0, t0 + 6};
            hp = boss ? new float[]{1} : new float[]{100, 100};
        }

        private int id(int i) { return boss ? -1 : i + 1; }

        private SkillFx.Foe view(int i) { return new SkillFx.Foe(id(i), xs[i], 0, boss ? 3 : 1, boss ? 1 : hp[i] / 100f, 100); }

        void walk(float hx, float dt) {
            if (boss) return;
            for (int i = 0; i < xs.length; i++) if (hp[i] > 0 && Math.abs(xs[i] - hx) > 10) xs[i] += Math.signum(hx - xs[i]) * 10 * dt;
        }

        private void dmg(int i, float m) {
            hits++;
            if (!boss) hp[i] -= m * 10;
        }

        @Override
        public java.util.List<SkillFx.Foe> foes(float x, float r) {
            java.util.List<SkillFx.Foe> out = new java.util.ArrayList<>();
            for (int i = 0; i < xs.length; i++) if (hp[i] > 0 && (boss || Math.abs(xs[i] - x) <= r + 2)) out.add(view(i));
            out.sort((p, q) -> Float.compare(Math.abs(p.x - x), Math.abs(q.x - x)));
            return out;
        }

        @Override
        public SkillFx.Foe foe(int id) {
            for (int i = 0; i < xs.length; i++) if (id(i) == id && hp[i] > 0) return view(i);
            return null;
        }

        @Override
        public void hit(float x0, float x1, float m, SkillFx.Fx f, java.util.List<SkillFx.St> E) {
            float half = boss ? 12 : 7;
            for (int i = 0; i < xs.length; i++) if (hp[i] > 0 && xs[i] + half >= x0 && xs[i] - half <= x1) dmg(i, m);
        }

        @Override
        public void hitOne(int id, float m, SkillFx.Fx f, java.util.List<SkillFx.St> E) {
            for (int i = 0; i < xs.length; i++) if (id(i) == id && hp[i] > 0) dmg(i, m);
        }

        @Override
        public void pull(float x0, float x1, float cx, float speed, float dt) { }

        @Override
        public void move(float x0, float x1, float dx) { }

        @Override
        public void wall(float x0, float x1) { }

        @Override
        public void taunt(float x) { }

        @Override
        public void heal(float frac) { }

        @Override
        public void buff(String kind, float dur) { }

        @Override
        public void shake(float n) { }

        @Override
        public float[] bounds() { return new float[]{4, Field.W - 4}; }

        @Override
        public void burst(float x, float y, int color, int n) { }
    }

    /** 전설 무기 고유 스킬(다가가기 · 공격 · 마무리 부품 모두): 움직이고 · 맞히고 · 빛나고 · 끝난다 (Windows 와 같은 동작표) */
    @Test
    public void everyLegendSkillMovesAndHits() throws Exception {
        JSONArray l = skillsFromApp().getJSONArray("legends");
        assertEquals("부품을 모두 쓰는 56개", 56, l.length());
        for (int i = 0; i < l.length(); i++) {
            SkillFx.Auto a = SkillFx.Auto.parse(l.getJSONObject(i));
            assertNotNull(a.name + " 동작표", a.legend);
            assertNotNull(a.name + " 무기 그림", a.legend.artRows);
            for (boolean boss : new boolean[]{false, true}) {
                TestWorld w = new TestWorld(boss, 140);
                SkillFx.Fx fx = SkillFx.castFx(a, 100, 1, 140, new float[]{140, 146}, 11, boss);
                CountPainter g = new CountPainter();
                float moved = 0;
                boolean ended = false;
                for (int t = 0; t < 300; t++) {
                    if (!SkillFx.stepFx(fx, 1 / 30f, w, 100)) { ended = true; break; }
                    if (fx.mv != null) moved = Math.max(moved, Math.max(Math.abs(fx.mv.x - 100), fx.mv.y));
                    SkillFx.drawFx(fx, g);
                }
                String what = a.name + (boss ? " (보스전)" : "");
                assertTrue(what + ": 끝난다", ended);
                assertTrue(what + ": 피해", w.hits > 0);
                assertTrue(what + ": 그림 · 빛", g.px > 50 && g.glow > 10);
                assertTrue(what + ": 용사가 움직인다", moved > 15);
            }
        }
    }

    @Test
    public void everyJobSkillHitsAndGlows() throws Exception {
        JSONObject k = skillsFromApp();
        JSONArray autos = k.getJSONArray("autos");
        assertEquals("84개 직업 스킬", 84, autos.length());
        java.util.Set<String> mechs = new java.util.HashSet<>();
        for (int i = 0; i < autos.length(); i++) {
            SkillFx.Auto a = SkillFx.Auto.parse(autos.getJSONObject(i));
            assertNotNull(a.job + " 동작표", a.legend);
            mechs.add(autos.getJSONObject(i).getJSONObject("seq").toString());
            // 필드처럼: 닿는 거리 안에 적 둘이 있을 때 시전 (적은 용사 쪽으로 걸어오고, 돌진하면 용사가 따라 움직인다)
            final float t0 = 100 + Math.min(a.reach * 0.6f, 40);
            for (boolean boss : new boolean[]{false, true}) {
                TestWorld w = new TestWorld(boss, t0);
                SkillFx.Fx fx = SkillFx.castFx(a, 100, 1, t0, new float[]{t0, t0 + 6}, 11, boss);
                CountPainter g = new CountPainter();
                float hx = 100;
                float moved = 0;
                boolean ended = false;
                for (int t = 0; t < 600; t++) {
                    w.walk(hx, 1 / 30f);
                    if (!SkillFx.stepFx(fx, 1 / 30f, w, hx)) { ended = true; break; }
                    if (fx.mv != null) {
                        // 돌진 · 순간이동(옆으로), 도약(위로), 회전(제자리에서 돈다)
                        if (!fx.mv.hold) hx = fx.mv.x;
                        moved = Math.max(moved, Math.max(Math.abs(fx.mv.x - 100), fx.mv.y));
                        if (fx.mv.face != 1) moved = Math.max(moved, 1);
                    }
                    SkillFx.drawFx(fx, g);
                }
                String what = a.job + " 「" + a.name + "」 " + a.mech + (boss ? " (보스전)" : "");
                assertTrue(what + ": 끝난다", ended);
                assertTrue(what + ": 피해", w.hits > 0);
                assertTrue(what + ": 그림", g.px > 10);
                assertTrue(what + ": 광원", g.glow > 0);
                assertEquals(what + ": 용사는 제자리 (이동하는 스킬은 전설 무기만)", 0, moved, 0);
            }
        }
        assertEquals("스킬마다 다른 동작 84가지", 84, mechs.size());
        // 원거리 기본 공격 3가지도 빛난다
        JSONObject ats = k.getJSONObject("attacks");
        for (String wt : new String[]{"staff", "gun", "bow"}) {
            SkillFx.Attack atk = SkillFx.Attack.parse(ats.getJSONObject(wt));
            SkillFx.Shot sh = SkillFx.makeShot(atk, 100, 11, 1, 150, 6, Field.projColor(atk.proj), wt.equals("bow") ? 0xffff8a3d : 0);
            CountPainter g = new CountPainter();
            SkillFx.drawShot(sh, g);
            assertTrue(wt + " 투사체", g.px > 0);
            if (!wt.equals("bow")) assertTrue(wt + " 투사체 빛", g.glow > 0);
            assertTrue(wt + " 날아간다", SkillFx.stepShot(sh, 0.1f) && sh.x > 100);
        }
    }

    @Test
    public void rangedHeroShootsWithoutKnockbackAndKeepsDistance() throws Exception {
        JSONObject ats = skillsFromApp().getJSONObject("attacks");
        Field f = Field.get(ctx);
        f.setup(setupWith("{\"attack\":" + ats.getJSONObject("bow") + ",\"attacks\":" + ats + ",\"glow\":\"#ff8a3d\"}"));
        f.advance(up);
        assertEquals("궁수 사거리", 66, f.attack.range, 0.01);
        assertEquals("원소 빛깔", 0xffff8a3d, f.shotGlow);
        f.hero.x = 60;
        Field.Slime s = dummy(f, 120, 100_000);
        boolean shot = false;
        boolean staggered = false;
        boolean kited = false;
        float minGap = 999;
        float firstHp = s.hp;
        for (int i = 0; i < 240; i++) {
            run(f, 33);
            shot |= !f.shots.isEmpty();
            staggered |= s.stagger > 0;
            kited |= f.hero.kite > 0;
            minGap = Math.min(minGap, Math.abs(s.x - f.hero.x));
            if (i == 20) save(render(f, FieldRenderer.STRIP, 1080, 294), "field-ranged.png");
            if (kited && shot && s.hp < firstHp) break;
        }
        assertTrue("화살을 쏜다", shot);
        assertTrue("화살이 맞는다", s.hp < firstHp);
        assertFalse("원거리 공격은 밀쳐내지 못한다", staggered);
        assertTrue("다가오면 조금 물러선다", kited);
        assertTrue("사거리 안에서 쏜다 (붙지 않음)", minGap > 8);
    }

    @Test
    public void warriorMeleeKnocksBack() throws Exception {
        Field f = field();
        assertTrue("기본은 근접", f.attack.melee());
        f.hero.x = 100;
        Field.Slime s = dummy(f, 116, 100_000);
        assertTrue("베면 밀쳐진다", runUntil(f, 3000, () -> s.stagger > 0));
        assertTrue("뒤로 날아간다", s.vx > 0);
        assertTrue("투사체 없음", f.shots.isEmpty());
    }

    @Test
    public void autoSkillsCastOnCooldownWhenTargetsAreInReach() throws Exception {
        JSONObject auto = autoOf("gunner");
        Field f = Field.get(ctx);
        f.setup(setupWith("{\"autos\":[" + auto + "],\"passive\":{\"multicast\":1}}"));
        f.advance(up);
        assertEquals(1, f.autos.size());
        f.hero.x = 80;
        Field.Slime s = dummy(f, 120, 100_000);
        run(f, 1700);
        assertTrue("2초 전에는 시전하지 않는다", f.skillFx.isEmpty());
        assertTrue("2초에 첫 시전", runUntil(f, 800, () -> !f.skillFx.isEmpty()));
        boolean named = false;
        for (Field.Lbl l : f.labels) named |= auto.getString("name").equals(l.text);
        assertTrue("스킬 이름이 뜬다", named);
        assertTrue("시전 빛", f.hero.castT > 0);
        run(f, 200);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-auto-skill.png");
        // 연속 시전 100%: 잠시 뒤 한 번 더 (×2)
        // (앞 동작이 끝난 뒤에)
        assertTrue(runUntil(f, 3000, () -> {
            for (Field.Lbl l : f.labels) if (l.text.endsWith("×2")) return true;
            return false;
        }));
        float hp = s.hp;
        run(f, 1500);
        assertTrue("스킬 피해", s.hp < hp);
        // 적이 없으면 기다렸다가, 닿는 거리에 들어오면 바로 시전
        f.slimes.clear();
        run(f, (long) (auto.getDouble("cd") * 1000) + 3000);
        assertTrue("대상이 없으면 시전하지 않는다", f.skillFx.isEmpty());
        assertTrue(f.hero.autoT[0] <= 0);
        dummy(f, f.hero.x + 30, 100_000);
        assertTrue("들어오면 바로", runUntil(f, 300, () -> !f.skillFx.isEmpty()));
    }

    @Test
    public void jobSkillsLeaveTheHeroFighting() throws Exception {
        JSONObject auto = autoOf("warrior");
        Field f = Field.get(ctx);
        f.setup(setupWith("{\"autos\":[" + auto + "]}"));
        f.advance(up);
        f.hero.x = 60;
        Field.Slime s = dummy(f, 80, 100_000);
        assertTrue("시전", runUntil(f, 4000, () -> !f.skillFx.isEmpty()));
        boolean[] locked = {false};
        boolean[] swung = {false};
        runUntil(f, 1200, () -> {
            locked[0] |= f.hero.mvLock > 0;
            swung[0] |= "attack".equals(f.hero.state);
            return false;
        });
        assertFalse("스킬이 용사를 옮기지 않는다", locked[0]);
        assertTrue("스킬 중에도 평타를 친다", swung[0]);
        assertTrue("스킬 피해", s.hp < s.maxHp);
    }

    @Test
    public void skillStatusEffectsHoldBurnPushAndExecute() throws Exception {
        Field f = field();
        // 용사는 멀리 (기본 공격이 닿지 않게)
        f.hero.x = 10;
        SkillFx.Fx fx = new SkillFx.Fx();
        fx.ox = 10;
        fx.dir = 1;
        fx.c = 0xffffffff;
        // 기절: 그 자리에서 멈춘다
        Field.Slime a = dummy(f, 150, 100_000);
        f.fieldWorld.hitOne(a.uid, 0.1f, fx, SkillFx.E(SkillFx.st("stun", 2)));
        assertTrue("기절", a.st.stun > 0);
        float ax = a.x;
        run(f, 1000);
        assertEquals("기절하면 움직이지 않는다", ax, a.x, 0.5f);
        // 빙결: 풀리면서 깨지는 피해
        Field.Slime b = dummy(f, 175, 100_000);
        f.fieldWorld.hitOne(b.uid, 0.1f, fx, SkillFx.E(SkillFx.st("freeze", 0.5f, 0, 2)));
        assertTrue("빙결", b.st.freeze > 0);
        float hb = b.hp;
        run(f, 800);
        assertTrue("얼음이 깨지며 피해", b.hp < hb - 10);
        // 화상: 0.5초마다 지속 피해
        Field.Slime c = dummy(f, 200, 100_000);
        f.fieldWorld.hitOne(c.uid, 0.1f, fx, SkillFx.E(SkillFx.st("burn", 2, 0, 0.5f)));
        float hc = c.hp;
        run(f, 1200);
        assertTrue("화상 지속 피해", c.hp < hc - 5);
        // 개구리: 개구리 그림으로 (그리기)
        f.fieldWorld.hitOne(a.uid, 0.1f, fx, SkillFx.E(SkillFx.st("frog", 3)));
        assertTrue("개구리", a.st.frog > 0);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-status.png");
        // 밀치기: 시전한 쪽에서 멀어진다
        f.fieldWorld.hitOne(c.uid, 0.1f, fx, SkillFx.E(SkillFx.PUSH(120, 10)));
        assertTrue("밀려난다", c.vx > 0);
        // 처형: 체력이 적게 남은 적은 한 번에
        Field.Slime d = dummy(f, 120, 100);
        d.hp = 20;
        f.fieldWorld.hitOne(d.uid, 0.1f, fx, SkillFx.E(SkillFx.st("exec", 0, 0.3f)));
        assertTrue("처형", d.dead);
        boolean label = false;
        for (Field.Lbl l : f.labels) label |= "처형!".equals(l.text);
        assertTrue("처형! 글자", label);
    }

    @Test
    public void passivesDodgeRegenAndLeech() throws Exception {
        Field f = Field.get(ctx);
        f.setup(setupWith("{\"passive\":{\"dodge\":1,\"regen\":0.02,\"leech\":0.5}}"));
        f.advance(up);
        f.hero.x = 100;
        Field.Slime s = dummy(f, 106, 100_000);
        s.atk = 50;
        float hp = f.hero.hp;
        f.hitHero(s);
        assertEquals("회피: 피해 없음", hp, f.hero.hp, 0.01);
        boolean miss = false;
        for (Field.Txt t : f.texts) miss |= "MISS".equals(t.text);
        assertTrue("MISS 표시", miss);
        f.slimes.clear();
        f.hero.hp = 40;
        f.hero.lastHit = f.time;
        run(f, 1000);
        assertTrue("초당 2% 회복 (맞은 직후에도)", f.hero.hp >= 40 + 140 * 0.02f * 0.9f);
        f.hero.hp = 40;
        Field.Slime t = dummy(f, 106, 100_000);
        f.damageSlime(t, new float[]{20, 0}, 1);
        assertTrue("흡혈", f.hero.hp > 45);
    }

    @Test
    public void bossFightShowsEveryonesSkillsOnSchedule() throws Exception {
        JSONObject fx = new JSONObject(resource("raid-from-app.json"));
        Field f = Field.get(ctx);
        f.setup(fx.getJSONObject("setup"));
        f.advance(up);
        JSONObject a = fx.getJSONObject("activity");
        long start = Field.wall() + 4000;
        a.put("startAt", start).put("arriveAt", start);
        f.setActivity(a);
        assertTrue(runUntil(f, 6000, () -> "dungeon".equals(f.scene)));
        assertTrue(runUntil(f, 5000, () -> Field.wall() >= start + 1000));
        assertTrue("원거리 용사는 보스에게 쏜다", runUntil(f, 1000, () -> {
            for (SkillFx.Shot sh : f.shots) if (sh.boss && sh.x > f.hero.x) return true;
            return false;
        }));
        assertTrue("2초: 나와 파티원의 자동 시전", runUntil(f, 2000, () -> Field.wall() >= start + 2300));
        boolean mine = false;
        int allyFx = 0;
        for (SkillFx.Fx e : f.skillFx) {
            mine |= e.owner == f.hero;
            if (e.owner instanceof Field.Ally) allyFx++;
            assertTrue("보스전 이펙트", e.boss);
        }
        assertTrue("내 스킬", mine);
        assertEquals("파티원 셋 모두", 3, allyFx);
        JSONArray c0 = a.getJSONArray("casts").getJSONArray(0);
        String myNum = String.format(Locale.ROOT, "%,d", c0.getInt(2));
        // 스킬 피해 숫자: 스킬이 처음 맞힐 때 (늦어도 1.5초 뒤)
        assertTrue("스킬 피해 숫자 " + myNum, runUntil(f, 1700, () -> {
            for (Field.Txt t : f.texts) if (myNum.equals(t.text)) return true;
            return false;
        }));
        boolean named = false;
        for (Field.Lbl l : f.labels) named |= a.getJSONObject("castSkills").getJSONObject(c0.getString(3)).getString("name").equals(l.text);
        assertTrue("내 스킬 이름", named);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-boss-casts.png");
        save(render(f, FieldRenderer.WALLPAPER, 1080, 2400), "field-boss-casts-wallpaper.png");
        // 늦게 들어오면 지난 시전은 건너뛴다
        Field.reset();
        Field g = Field.get(ctx);
        g.setup(fx.getJSONObject("setup"));
        g.advance(up);
        a.put("startAt", Field.wall() - 30_000).put("arriveAt", Field.wall() - 30_000);
        g.setActivity(a);
        assertEquals("dungeon", g.scene);
        assertTrue("지난 시전은 건너뜀", g.place.casts[g.place.castIdx].sec >= 29);
    }

    // ── 사냥터 10단계: 단계 몬스터 · 원거리 투사체 · 보스 등장 · 보스 스킬 (battle.js 와 같은 규칙) ───────────────────

    /** 앱(field-sync.js)이 단계마다 보내는 용사 정보 (처치 수는 보스 직전 67,199) */
    private JSONObject stageSetup(int n) throws Exception {
        return new JSONObject(resource("stages-from-app.json")).getJSONArray("stages").getJSONObject(n - 1);
    }

    /** 단계 필드 (용사는 쓰러지지 않게) */
    private Field stageField(int n) throws Exception {
        Field f = Field.get(ctx);
        f.setup(stageSetup(n));
        f.advance(up);
        f.maxHp = 1_000_000;
        f.hero.hp = 1_000_000;
        return f;
    }

    @Test
    public void stageMonstersComeFromTheStageTable() throws Exception {
        Field f = stageField(3);
        assertEquals(3, f.stageN);
        assertEquals("바위 협곡", f.stage.name);
        assertEquals("근거리 2 · 원거리 1", 3, f.stage.monsters.length);
        assertEquals("ranged", f.stage.monsters[2].role);
        f.spawnMin = 0.1f;
        f.spawnMax = 0.2f;
        f.spawnMaxAlive = 30;
        java.util.Set<String> seen = new java.util.HashSet<>();
        assertTrue("세 종류가 모두 나온다", runUntil(f, 30000, () -> {
            for (Field.Slime s : f.slimes) if (!"metal".equals(s.kind) && !"gold".equals(s.kind)) seen.add(s.name);
            return seen.size() >= 3;
        }));
        assertTrue(seen.contains("바위 게") && seen.contains("코볼트 전사") && seen.contains("코볼트 투석꾼"));
        for (Field.Slime s : f.slimes) {
            if ("코볼트 투석꾼".equals(s.name)) { assertEquals("imp", s.arch); assertEquals("walk", s.move); assertEquals(66, s.range, 0.01); }
            if ("바위 게".equals(s.name)) assertEquals("crab", s.arch);
        }
        assertTrue(f.describe().startsWith("3단계 바위 협곡"));
    }

    @Test
    public void rangedMonsterShootsAndCannotBePushedByRangedHero() throws Exception {
        Field f = stageField(6);
        f.spawnMaxAlive = 0;
        Field.Slime m = f.stageMob(f.stage.monsters[2], "normal");  // 서리 정령 (나는 원거리)
        m.x = f.hero.x + 50;
        m.face = -1;
        m.entered = true;
        m.hp = m.maxHp = 1_000_000;
        f.slimes.add(m);
        assertEquals("fly", m.move);
        assertTrue("공중에 떠 있다", m.y > 3);
        assertTrue("얼음 조각을 쏜다", runUntil(f, 8000, () -> !f.mobShots.isEmpty()));
        Field.MobShot sh = f.mobShots.get(0);
        assertEquals("ice", sh.kind);
        assertEquals(0xffbfefff, sh.color);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-stage6-ranged.png");
        float hp = f.hero.hp;
        assertTrue("맞으면 피해", runUntil(f, 8000, () -> f.hero.hp < hp));
    }

    @Test
    public void bossAppearsAfterTheWeeklyKillsAndStageAdvances() throws Exception {
        Field f = stageField(1);
        f.spawnMaxAlive = 0;
        assertFalse("아직 목표 전", f.bossDue());
        Field.Slime m = f.stageMob(f.stage.monsters[0], "normal");
        m.x = f.hero.x + 6;
        m.entered = true;
        f.slimes.add(m);
        f.damageSlime(m, new float[]{1e6f, 0}, 1);
        assertEquals("사냥터 처치", 1, f.rFieldKills);
        assertFalse("필드는 처치 수를 직접 올리지 않는다 (앱 엔진이 센다)", f.bossDue());
        f.stage.kills = f.stage.target; // 앱 엔진이 센 처치 수를 다시 보내 준 것처럼
        f.stage.locked = true;
        assertFalse("성장 조건을 못 채우면 보스가 안 나온다", f.bossDue());
        f.stage.locked = false;
        assertTrue("목표 → 보스", f.bossDue());
        run(f, 100);
        assertTrue("경고", f.bossCall > 0);
        boolean warn = false;
        for (Field.Txt t : f.texts) warn |= "WARNING!".equals(t.text);
        assertTrue(warn);
        assertTrue("보스 등장", runUntil(f, 4000, () -> f.boss != null));
        assertEquals("왕버섯 대장", f.boss.name);
        assertEquals("mush", f.boss.arch);
        assertEquals(2, f.boss.size);
        assertTrue(f.boss.crown);
        assertTrue(f.describe().startsWith("왕버섯 대장 전투 중"));
        assertTrue("보스가 들어온다", runUntil(f, 12000, () -> f.boss.entered));
        save(render(f, FieldRenderer.STRIP, 1080, 294), "field-stage1-boss.png");
        // 보스가 있는 동안 다른 몬스터는 안 나온다
        f.spawnMaxAlive = 5;
        f.spawnT = 0;
        run(f, 500);
        for (Field.Slime s : f.slimes) assertTrue("보스만", "boss".equals(s.kind));
        // 처치 → 보고 (보스 단계 · 처치 수)
        Field.Slime b = f.boss;
        f.damageSlime(b, new float[]{1e7f, 0}, 1);
        assertTrue(b.dead);
        assertEquals(1, f.bossDown);
        assertNull(f.boss);
        JSONObject rep = f.take().getJSONObject("report");
        assertEquals(1, rep.getInt("boss"));
        assertEquals(1, rep.getInt("stage"));
        assertEquals(2, rep.getInt("fieldKills"));
        assertEquals("가져가면 비움", 0, f.take().getJSONObject("report").getInt("boss"));
        run(f, 3000);
        assertNull("쓰러뜨린 보스는 단계가 오를 때까지 다시 안 나온다", f.boss);
        assertEquals(0, f.bossCall, 0.001);
        // 앱: 엔진이 다음 단계로 → 새 용사 정보 + 단계 이벤트
        f.setup(stageSetup(2));
        f.event(new JSONObject().put("type", "fieldStage").put("from", 1).put("to", 2).put("name", "안개 숲").put("boss", "왕버섯 대장"));
        assertEquals(2, f.stageN);
        assertEquals(0, f.bossDown);
        boolean clear = false;
        for (Field.Txt t : f.texts) clear |= "STAGE CLEAR!".equals(t.text);
        assertTrue(clear);
        boolean label = false;
        for (Field.Lbl l : f.labels) label |= "2단계 「안개 숲」".equals(l.text);
        assertTrue(label);
    }

    /** 손맛: 늦게 빠지는 체력 · 눌림 · 갈라짐 · 순간 멈춤 · 떨어지는 보스 · 격분 (battle.js 와 같은 규칙) */
    @Test
    public void hitsFeelHeavy() throws Exception {
        Field f = stageField(1);
        f.spawnMaxAlive = 0;
        f.hero.x = 20;
        Field.Slime m = f.stageMob(f.stage.monsters[0], "normal");
        m.x = 190;
        m.entered = true;
        m.hp = m.maxHp = 100;
        m.lagHp = 100;
        f.slimes.add(m);
        f.damageSlime(m, new float[]{40 + m.def * 0.5f, 0}, 1);
        assertEquals("체력은 바로", 60, m.hp, 1.01f);
        run(f, 200);
        assertEquals("잃은 만큼은 0.3초 남는다", 100, m.lagHp, 0.01f);
        run(f, 700);
        assertEquals("그 뒤 빠진다", m.hp, m.lagHp, 0.01f);
        assertTrue("눌렸다가 되튄다", Field.hitSquash(Field.HIT_T, 1) > 0.2f && Field.hitSquash(Field.HIT_T - 0.13f, 1) < 0);
        assertEquals(0, Field.hitSquash(0, 1), 0);
        f.damageSlime(m, new float[]{1e6f, 0}, 1);
        run(f, 120);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "feel-split.png");
        // 보스: 자리를 알리고 → 하늘에서 떨어져 → 착지
        f.stage.kills = f.stage.target;
        f.hero.x = 60;
        assertTrue(runUntil(f, 4000, () -> f.bossCall > 0 && f.bossCall < 0.5f));
        assertTrue("용사 반대편", Math.abs(f.bossX - f.hero.x) > 40);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "feel-target.png");
        assertTrue(runUntil(f, 2000, () -> f.boss != null));
        Field.Slime b = f.boss;
        assertTrue("떨어지는 중", b.drop && b.y > 20 && !b.entered);
        assertTrue("착지", runUntil(f, 1500, () -> !b.drop));
        assertTrue(b.entered && b.y == 0 && b.hitT > 0);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "feel-land.png");
        // 격분은 30% 아래에서만
        b.hp = b.maxHp = 1e9f;
        run(f, 100);
        assertFalse(b.rage);
        b.hp = b.maxHp * 0.25f;
        run(f, 100);
        assertTrue("격분", b.rage);
        save(render(f, FieldRenderer.STRIP, 1080, 294), "feel-rage.png");
        // 보스 처치: 0.2초 동안 필드가 멈춘다
        f.damageSlime(b, new float[]{1e12f, 0}, 1);
        assertTrue(b.dead);
        assertEquals(0.2f, f.stopT, 0.001f);
        float t0 = f.time;
        run(f, 150);
        assertEquals("멈춤", t0, f.time, 0.001f);
        run(f, 200);
        assertTrue("다시 흐른다", f.time > t0 + 0.1f);
        // 줄이기 설정이면 멈추지 않는다
        f.calmFx = true;
        f.hitStop(0.2f, true);
        assertEquals(0, f.stopT, 0.001f);
    }

    @Test
    public void everyStageBossCyclesItsThreeSkills() throws Exception {
        String[] kinds = {"nova", "charge", "drop", "pool", "tornado", "spikes", "drop", "combo", "bolt", "beam"};
        for (int n = 1; n <= 10; n++) {
            Field.reset();
            Store.prefs(ctx).edit().clear().commit();
            Field f = stageField(n);
            f.spawnMaxAlive = 0;
            f.stage.kills = f.stage.target;
            assertTrue(n + "단계 보스", runUntil(f, 5000, () -> f.boss != null));
            Field.Slime b = f.boss;
            b.hp = b.maxHp = 1e9f;
            assertEquals(kinds[n - 1], b.skill.kind);
            assertEquals("고유 2개 + 소환", 3, b.skills.length);
            assertTrue(n + "단계 보스 입장", runUntil(f, 15000, () -> b.entered));
            b.skillT = 0;
            assertTrue(n + "단계 예고", runUntil(f, 3000, () -> b.cast != null && "tele".equals(b.cast.phase) && b.cast.t > 0.4f));
            boolean named = false;
            for (Field.Lbl l : f.labels) named |= b.skill.name.equals(l.text);
            assertTrue("스킬 이름", named);
            save(render(f, FieldRenderer.STRIP, 1080, 294), String.format(Locale.ROOT, "field-stage%02d-tele.png", n));
            assertTrue(n + "단계 발동", runUntil(f, 3000, () -> b.cast != null && "act".equals(b.cast.phase)));
            String k = kinds[n - 1];
            if (!"charge".equals(k)) {
                String hz = "pool".equals(k) ? "glob" : "spikes".equals(k) ? "spike" : "combo".equals(k) ? "hit" : k;
                boolean has = false;
                for (Field.Hazard z : f.hazards) has |= hz.equals(z.kind);
                assertTrue(n + "단계 효과 " + hz, has);
            }
            int wait = "pool".equals(k) ? 800 : "drop".equals(k) ? 450 : "charge".equals(k) ? 300 : 200;
            run(f, wait);
            save(render(f, FieldRenderer.STRIP, 1080, 294), String.format(Locale.ROOT, "field-stage%02d-act.png", n));
            if (n == 10) save(render(f, FieldRenderer.WALLPAPER, 1080, 2400), "field-stage10-wallpaper.png");
            // 두 번째: 빛나는 연속 공격 → 세 번째: 이 사냥터 몬스터 소환
            for (int i = 1; i <= 2; i++) {
                f.maxHp = 1000000000;
                f.hero.hp = f.maxHp;
                assertTrue(n + "단계 스킬 끝", runUntil(f, 6000, () -> b.cast == null));
                b.skillT = 0;
                assertTrue(n + "단계 스킬 " + (i + 1), runUntil(f, 5000, () -> b.cast != null && "act".equals(b.cast.phase)));
                assertEquals(i == 1 ? "combo" : "summon", b.skill.kind);
                assertEquals(b.skills[i], b.skill);
                boolean lit = false;
                for (Field.Hazard z : f.hazards) lit |= "hit".equals(z.kind);
                assertTrue("빛나는 범위", lit);
                run(f, i == 1 ? 1000 : 400);
                save(render(f, FieldRenderer.STRIP, 1080, 294), String.format(Locale.ROOT, "field-stage%02d-skill%d.png", n, i + 1));
            }
            int minions = 0;
            for (Field.Slime s : f.slimes) {
                if (!s.summoned) continue;
                minions++;
                boolean own = false;
                for (Field.MonDef d : f.stage.monsters) own |= d.id.equals(s.color);
                assertTrue("이 사냥터 몬스터", own);
            }
            assertTrue(n + "단계 소환 " + minions, minions >= 1);
        }
    }

    @Test
    public void stageCoinsAndBackgroundFollowTheStage() throws Exception {
        Field f = stageField(7);
        assertEquals("동전 하루 상한 (단계)", 240, f.coinsLeft);
        f.coinsLeft = 10;
        for (int i = 0; i < 3; i++) {
            Field.Coin c = new Field.Coin();
            c.x = f.hero.x;
            c.y = f.hero.y + 10;
            c.t = 1;
            c.magnet = true;
            c.value = f.stage.coin;
            f.coins.add(c);
        }
        run(f, 300);
        assertEquals("한 닢 4G, 상한까지만", 10, f.rCoins);
        assertEquals(0, f.coinsLeft);
        int[] day = FieldRenderer.groundPalette(f.stage, false);
        assertEquals("화산 지대 풀밭", 0xff5a3a36, day[2]);
        int[] classic = FieldRenderer.groundPalette(stageField1Stage(), false);
        assertEquals("1단계는 원래 사냥터 색", 0xff9cc4e4, classic[0]);
        assertEquals(0xff4f9a45, classic[2]);
        assertEquals("1단계 밤", 0xff2b6d3b, FieldRenderer.groundPalette(stageField1Stage(), true)[2]);
        assertEquals("단계 정보가 없으면 원래 색", 0xff6fae7a, FieldRenderer.groundPalette(null, false)[1]);
        assertEquals("1단계 배경화면 흙은 원래 흙색", 0xff5a3d26, classic[5]);
        int[] abyss = FieldRenderer.groundPalette(Field.StageInfo.parse(stageSetup(10).getJSONObject("stage")), false);
        assertTrue("심연의 흙은 보랏빛 (파랑 > 초록)", android.graphics.Color.blue(abyss[5]) > android.graphics.Color.green(abyss[5]));
    }

    private Field.StageInfo stageField1Stage() throws Exception {
        return Field.StageInfo.parse(stageSetup(1).getJSONObject("stage"));
    }

    @Test
    public void killedBossIsRememberedAcrossRestart() throws Exception {
        // 앱 플러그인(WidgetBridgePlugin.fieldSetup)처럼 설정을 저장해 둔다
        Store.prefs(ctx).edit().putString(Field.PREF_SETUP, stageSetup(4).toString()).commit();
        Field f = stageField(4);
        f.spawnMaxAlive = 0;
        f.stage.kills = f.stage.target;
        assertTrue(runUntil(f, 5000, () -> f.boss != null));
        f.damageSlime(f.boss, new float[]{1e8f, 0}, 1);
        f.save();
        Field.reset();
        Field g = Field.get(ctx);
        assertEquals("다시 켜도 같은 단계", 4, g.stageN);
        assertEquals("쓰러뜨린 보스 기억", 4, g.bossDown);
        assertEquals("아직 안 넘긴 보고", 4, g.take().getJSONObject("report").getInt("boss"));
    }

    // ── 전직 모습: 2차 망토 · 3차 발밑 오라 ───────────────────────────────

    private static boolean hasColor(Bitmap b, int color) {
        for (int y = 0; y < b.getHeight(); y++) for (int x = 0; x < b.getWidth(); x++) if (b.getPixel(x, y) == color) return true;
        return false;
    }

    private static boolean samePixels(Bitmap a, Bitmap b) {
        if (a.getWidth() != b.getWidth() || a.getHeight() != b.getHeight()) return false;
        for (int y = 0; y < a.getHeight(); y++) for (int x = 0; x < a.getWidth(); x++) if (a.getPixel(x, y) != b.getPixel(x, y)) return false;
        return true;
    }

    @Test
    public void secondJobCapeAndThirdJobAuraMatchTheJobTable() throws Exception {
        JSONObject gear = new JSONObject(SETUP).getJSONObject("gear");
        JSONObject plain = new JSONObject(gear.toString());
        JSONObject warrior = new JSONObject(gear.toString()).put("job", "warrior");
        JSONObject knight = new JSONObject(gear.toString()).put("job", "knight");
        JSONObject guardian = new JSONObject(gear.toString()).put("job", "guardian");
        JSONObject sniper = new JSONObject(gear.toString()).put("job", "sniper");
        // 1차까지는 망토가 그대로, 2차부터 직업 망토 (기사: 파란 망토 + 흰 방패 문양)
        assertTrue(samePixels(PixelArt.hero(ctx, "idle0", plain, 1, false), PixelArt.hero(ctx, "idle0", warrior, 1, false)));
        Bitmap k = PixelArt.hero(ctx, "idle0", knight, 1, false);
        assertTrue("기사 망토 색", hasColor(k, 0xffef346c));
        assertTrue("기사 문양 색", hasColor(k, 0xffe6eaf0));
        assertFalse(hasColor(PixelArt.hero(ctx, "idle0", plain, 1, false), 0xffef346c));
        Bitmap sn = PixelArt.hero(ctx, "walk1", sniper, 1, true);
        assertTrue("저격수 망토 색", hasColor(sn, 0xff237940));
        assertTrue("저격수 과녁 문양", hasColor(sn, 0xffff4d6d));
        // 3차는 거쳐 온 2차 망토 그대로 + 오라
        assertTrue(samePixels(k, PixelArt.hero(ctx, "idle0", guardian, 1, false)));
        assertNotEquals(PixelArt.gearSig(knight), PixelArt.gearSig(guardian));
        assertEquals(0, PixelArt.jobAura(ctx, plain));
        assertEquals(0, PixelArt.jobAura(ctx, warrior));
        assertEquals(0, PixelArt.jobAura(ctx, knight));
        assertEquals(0xff8fb3ff, PixelArt.jobAura(ctx, guardian));
        assertEquals(0xffff4d6d, PixelArt.jobAura(ctx, new JSONObject().put("job", "deadeye")));
        // 쓰러진 자세도 망토 색은 직업 색 (작은 망토)
        assertTrue(hasColor(PixelArt.hero(ctx, "faint", knight, 1, false), 0xffef346c));

        // 필드: 같은 순간을 2차(기사) · 3차(가디언)로 그려 보면 발밑 오라만 다르다 (푸른 빛)
        Field f = Field.get(ctx);
        f.setup(setupWith("{\"gear\":" + knight + "}"));
        f.advance(up);
        run(f, 600);
        Bitmap before = render(f, FieldRenderer.STRIP, 1080, 294);
        save(before, "field-job-cape.png");
        f.gear = guardian;
        Bitmap after = render(f, FieldRenderer.STRIP, 1080, 294);
        save(after, "field-job-aura.png");
        int n = 0, x0 = 9999, x1 = -1, y1 = -1;
        long dr = 0, db = 0;
        for (int y = 0; y < after.getHeight(); y++) {
            for (int x = 0; x < after.getWidth(); x++) {
                int a = before.getPixel(x, y), b = after.getPixel(x, y);
                if (a == b) continue;
                n++;
                x0 = Math.min(x0, x);
                x1 = Math.max(x1, x);
                y1 = Math.max(y1, y);
                dr += Color.red(b) - Color.red(a);
                db += Color.blue(b) - Color.blue(a);
            }
        }
        assertTrue("오라가 그려진다: " + n, n > 300);
        assertTrue("오라는 용사 발밑에만: " + x0 + "~" + x1, x1 - x0 < 1080 / 3);
        assertTrue("오라는 땅 가까이: " + y1, y1 > 294 * 2 / 3);
        assertTrue("가디언 오라는 푸른 빛: r " + dr + " b " + db, db > dr);
        // 자는 동안 · 쓰러지면 오라가 꺼진다
        f.hero.state = "faint";
        Bitmap faint = render(f, FieldRenderer.STRIP, 1080, 294);
        f.gear = knight;
        assertTrue(samePixels(faint, render(f, FieldRenderer.STRIP, 1080, 294)));
    }

    @Test
    public void raidAlliesWearTheirJobCapeAndAura() throws Exception {
        Field f = field();
        run(f, 500);
        long startAt = Field.wall() + 3000;
        JSONObject a = raid(startAt, 10_000_000, 10);
        a.put("allies", new JSONArray()
                .put(new JSONObject().put("weapon", "epic").put("armor", "rare").put("weaponType", "bow").put("job", "hawkeye"))
                .put(new JSONObject().put("weapon", "rare").put("helmet", "epic").put("weaponType", "staff").put("job", "pyromancer")));
        f.setActivity(a);
        assertTrue(runUntil(f, 4000, () -> "dungeon".equals(f.scene)));
        assertTrue(runUntil(f, 7000, () -> Field.wall() >= startAt + 1500));
        assertEquals(2, f.allies.size());
        assertEquals("hawkeye", PixelArt.jobId(f.allies.get(0).gear));
        Bitmap b = render(f, FieldRenderer.STRIP, 1080, 294);
        save(b, "field-raid-jobs.png");
        // 매의 눈(3차, 저격수 갈래): 저격수 망토 + 금빛 오라, 화염술사(2차): 보라 망토
        assertEquals(0xffffcc33, PixelArt.jobAura(ctx, f.allies.get(0).gear));
        assertEquals(0, PixelArt.jobAura(ctx, f.allies.get(1).gear));
        assertTrue(hasColor(PixelArt.hero(ctx, "idle0", f.allies.get(0).gear, 1, false), 0xff237940));
        assertTrue(hasColor(PixelArt.hero(ctx, "idle0", f.allies.get(1).gear, 1, false), 0xff5835ef));
    }

    /* ── 풀세트 이펙트 · 장착 장비 모습 (set-fx.js · item-art.js 와 같은 식) ── */

    private JSONObject setFxFixture() throws Exception {
        return new JSONObject(resource("setfx-from-app.json"));
    }

    @Test
    public void setFxPatternsMatchTheAppFormula() throws Exception {
        JSONObject parts = setFxFixture().getJSONObject("parts");
        assertEquals("무늬 16가지", 16, parts.length());
        SetFx.Parts p = new SetFx.Parts();
        java.util.Iterator<String> kinds = parts.keys();
        int scenes = 0;
        while (kinds.hasNext()) {
            String kind = kinds.next();
            JSONArray list = parts.getJSONArray(kind);
            for (int i = 0; i < list.length(); i++) {
                JSONObject sc = list.getJSONObject(i);
                double t = sc.getDouble("t");
                SetFx.parts(kind, t, p);
                String at = kind + " t=" + t;
                JSONArray glows = sc.getJSONArray("glows");
                JSONArray dots = sc.getJSONArray("dots");
                assertEquals(at + " 빛 수", glows.length(), p.nGlows);
                assertEquals(at + " 도트 수", dots.length(), p.nDots);
                for (int g = 0; g < glows.length(); g++) {
                    JSONObject e = glows.getJSONObject(g);
                    int j = g * SetFx.GLOW;
                    assertEquals(at + " 빛 x", e.getDouble("x"), p.glows[j], 1e-9);
                    assertEquals(at + " 빛 y", e.getDouble("y"), p.glows[j + 1], 1e-9);
                    assertEquals(at + " 빛 r", e.getDouble("r"), p.glows[j + 2], 1e-9);
                    assertEquals(at + " 빛 색", e.getInt("c"), (int) p.glows[j + 3]);
                    assertEquals(at + " 빛 a", e.getDouble("a"), p.glows[j + 4], 1e-9);
                }
                for (int d = 0; d < dots.length(); d++) {
                    JSONObject e = dots.getJSONObject(d);
                    int j = d * SetFx.DOT;
                    String dd = at + " 도트 " + d;
                    assertEquals(dd + " x", e.getDouble("x"), p.dots[j], 1e-9);
                    assertEquals(dd + " y", e.getDouble("y"), p.dots[j + 1], 1e-9);
                    assertEquals(dd + " w", e.getDouble("w"), p.dots[j + 2], 1e-9);
                    assertEquals(dd + " h", e.getDouble("h"), p.dots[j + 3], 1e-9);
                    assertEquals(dd + " 색", e.getInt("c"), (int) p.dots[j + 4]);
                    assertEquals(dd + " a", e.getDouble("a"), p.dots[j + 5], 1e-9);
                    assertEquals(dd + " 앞", e.getBoolean("front"), p.dots[j + 6] != 0);
                }
                scenes++;
            }
        }
        assertEquals(16 * 6, scenes);
        // 풀세트 테두리 진하기 (setFxOutline)
        JSONArray ol = setFxFixture().getJSONArray("outline");
        for (int i = 0; i < ol.length(); i++) {
            JSONObject o = ol.getJSONObject(i);
            assertEquals("테두리 t=" + o.getDouble("t"), o.getDouble("a"), SetFx.outline(o.getDouble("t")), 1e-9);
        }
        // 모르는 무늬는 학자 무늬(setFxParts 의 default), 없으면 아무것도 안 그린다
        SetFx.Parts g = new SetFx.Parts();
        SetFx.parts("glyphs", 2.5, g);
        SetFx.parts("???", 2.5, p);
        assertEquals(g.nDots, p.nDots);
        for (int i = 0; i < g.nDots * SetFx.DOT; i++) assertEquals(g.dots[i], p.dots[i], 0);
        SetFx.parts(null, 2.5, p);
        assertEquals(0, p.nDots + p.nGlows);
    }

    /** 앱이 그린 줄(gear.rows) · 팔레트(gear.palette)를 칸 하나 틀리지 않고 그리는지 */
    private void assertDrawsAppRows(JSONObject gear, String who) throws Exception {
        JSONObject rows = gear.getJSONObject("rows");
        java.util.Map<Character, Integer> pal = PixelArt.palette(gear.getJSONObject("palette"));
        String[] poses = {"idle0", "idle1", "walk0", "walk1", "atk0", "atk1", "atk2", "hurt", "faint", "blink"};
        assertEquals(who + ": 자세 10개", poses.length, rows.length());
        for (String pose : poses) {
            JSONArray r = rows.getJSONArray(pose);
            assertEquals(who + " " + pose + ": 24줄", 24, r.length());
            for (boolean flip : new boolean[]{false, true}) {
                Bitmap b = PixelArt.hero(ctx, pose, gear, 2, flip);
                assertEquals(64, b.getWidth());
                assertEquals(48, b.getHeight());
                for (int y = 0; y < 24; y++) {
                    String line = r.getString(y);
                    assertEquals(32, line.length());
                    for (int x = 0; x < 32; x++) {
                        char ch = line.charAt(x);
                        Integer c = ch == '.' ? null : pal.get(ch);
                        int want = c == null ? Color.TRANSPARENT : c;
                        int px = flip ? 31 - x : x;
                        int got = b.getPixel(px * 2 + 1, y * 2 + 1);
                        String at = who + " " + pose + (flip ? " 뒤집음" : "") + " (" + x + "," + y + ") " + ch;
                        if (Color.alpha(want) == 255 || want == Color.TRANSPARENT) {
                            assertEquals(at, want, got);
                        } else {
                            // 반투명 칸(휘두름 빛)은 곱해 둔 알파 때문에 한두 단계 차이가 날 수 있다
                            assertEquals(at + " 알파", Color.alpha(want), Color.alpha(got), 2);
                            assertEquals(at + " 빨강", Color.red(want), Color.red(got), 3);
                            assertEquals(at + " 초록", Color.green(want), Color.green(got), 3);
                            assertEquals(at + " 파랑", Color.blue(want), Color.blue(got), 3);
                        }
                    }
                }
            }
        }
    }

    @Test
    public void heroAndAlliesWearWhatTheAppDrew() throws Exception {
        // 세트 4부위를 낀 용사: 투구 · 갑옷 · 망토 · 무기 · 자세마다 앱(composeHero)과 같은 그림
        JSONObject fx = setFxFixture();
        JSONObject gear = fx.getJSONObject("full").getJSONObject("setup").getJSONObject("gear");
        assertDrawsAppRows(gear, "세트 용사");
        assertDrawsAppRows(fx.getJSONObject("raid").getJSONObject("setup").getJSONObject("gear"), "레이드 세트 용사");
        assertDrawsAppRows(fx.getJSONObject("partial").getJSONObject("setup").getJSONObject("gear"), "3부위 용사");
        // 장비마다 그림이 다르다 (같은 자세라도)
        assertFalse(samePixels(PixelArt.hero(ctx, "idle0", gear, 1, false),
                PixelArt.hero(ctx, "idle0", fx.getJSONObject("raid").getJSONObject("setup").getJSONObject("gear"), 1, false)));
        // 레이드 파티원(가상 플레이어)도 앱이 그린 장비 모습 그대로 + 모습 열쇠
        JSONObject raid = new JSONObject(resource("raid-from-app.json"));
        JSONArray allies = raid.getJSONObject("activity").getJSONArray("allies");
        assertEquals(3, allies.length());
        java.util.Set<String> looks = new java.util.HashSet<>();
        for (int i = 0; i < allies.length(); i++) {
            JSONObject ag = allies.getJSONObject(i); // 파티원 항목 = 장비 요약 그대로 (allyForField)
            assertFalse("파티원 " + i + ": 장비 모습 열쇠", ag.optString("look", "").isEmpty());
            looks.add(ag.getString("look"));
            assertDrawsAppRows(ag, "파티원 " + i);
        }
        assertEquals("파티원마다 다른 모습", 3, looks.size());
        // 필드가 받은 파티원도 같은 그림
        Field f = Field.get(ctx);
        f.setup(raid.getJSONObject("setup"));
        f.advance(up);
        JSONObject a = raid.getJSONObject("activity");
        long start = Field.wall() + 4000;
        a.put("startAt", start).put("arriveAt", start);
        f.setActivity(a);
        assertTrue(runUntil(f, 6000, () -> "dungeon".equals(f.scene)));
        for (int i = 0; i < 3; i++) {
            assertTrue("필드 파티원 " + i, samePixels(PixelArt.hero(ctx, "idle0", f.allies.get(i).gear, 1, false),
                    PixelArt.hero(ctx, "idle0", allies.getJSONObject(i), 1, false)));
        }
        // 용사 그림 줄이 없는 예전 요약은 예전처럼 sprites.json 으로 그린다
        JSONObject old = new JSONObject("{\"weapon\":\"epic\",\"helmet\":\"rare\",\"armor\":\"epic\",\"cape\":\"legendary\",\"weaponType\":\"sword\"}");
        Bitmap ob = PixelArt.hero(ctx, "idle0", old, 1, false);
        assertEquals(32, ob.getWidth());
        assertTrue("예전 요약도 그려진다", hasColor(ob, PixelArt.color("#ff1a1423")));
    }

    @Test
    public void fullSetShowsItsEffectAndHeroWearsItemArtColors() throws Exception {
        JSONObject fx = setFxFixture();
        JSONObject full = fx.getJSONObject("full");
        JSONObject gear = full.getJSONObject("setup").getJSONObject("gear");
        Field f = Field.get(ctx);
        // 3부위만: 이펙트 없음 · 레이드 세트 4부위: 레이드 무늬
        f.setup(fx.getJSONObject("partial").getJSONObject("setup"));
        assertNull(f.setFxKind);
        f.setup(fx.getJSONObject("raid").getJSONObject("setup"));
        assertEquals(fx.getJSONObject("raid").getString("kind"), f.setFxKind);
        // 세트 4부위: 세트 테마 무늬 · 세트 장식 색 · 보석 색 (앱이 보낸 그대로)
        f.setup(setupWith("{\"gear\":" + gear + "}"));
        JSONObject sfx = gear.getJSONObject("setFx");
        assertEquals(full.getString("kind"), f.setFxKind);
        assertEquals(PixelArt.color(sfx.getString("c1")), f.setFxC1);
        assertEquals(PixelArt.color(sfx.getString("c2")), f.setFxC2);
        assertEquals(0xff, Color.alpha(f.setFxC1));

        // 용사 그림: 장착 장비 아이콘과 같은 색 (투구 h · 갑옷 a · 망토 c · 무기 1)
        JSONObject colors = gear.getJSONObject("colors");
        java.util.Map<Character, Integer> pal = PixelArt.heroPalette(ctx, gear);
        for (String k : new String[]{"h", "H", "a", "A", "c", "C", "1", "2"}) {
            assertEquals("용사 그림 색 " + k, PixelArt.color(colors.getString(k)), (int) pal.get(k.charAt(0)));
        }
        Bitmap worn = PixelArt.hero(ctx, "idle0", gear, 1, false);
        assertTrue("투구 · 갑옷 색", hasColor(worn, PixelArt.color(colors.getString("h"))));
        assertTrue("무기 색", hasColor(worn, PixelArt.color(colors.getString("1"))));
        // 같은 등급이라도 장비가 다르면 그림이 다르다 (그림 캐시 열쇠도 다르다) — 등급만 아는 예전 요약과 비교
        JSONObject bare = new JSONObject(gear.toString());
        bare.remove("colors");
        bare.remove("look");
        bare.remove("rows");
        bare.remove("palette");
        assertNotEquals(PixelArt.gearSig(bare), PixelArt.gearSig(gear));
        assertFalse(samePixels(worn, PixelArt.hero(ctx, "idle0", bare, 1, false)));

        // 필드: 같은 순간을 이펙트 있이 · 없이 그리면 용사 둘레만 다르다
        f.advance(up);
        run(f, 600);
        Bitmap on = render(f, FieldRenderer.STRIP, 1080, 294);
        save(on, "field-set-fx.png");
        String kind = f.setFxKind;
        f.setFxKind = null;
        Bitmap off = render(f, FieldRenderer.STRIP, 1080, 294);
        int n = 0, x0 = 9999, x1 = -1, y0 = 9999, y1 = -1;
        for (int y = 0; y < on.getHeight(); y++) {
            for (int x = 0; x < on.getWidth(); x++) {
                if (on.getPixel(x, y) == off.getPixel(x, y)) continue;
                n++;
                x0 = Math.min(x0, x);
                x1 = Math.max(x1, x);
                y0 = Math.min(y0, y);
                y1 = Math.max(y1, y);
            }
        }
        assertTrue("세트 이펙트가 그려진다: " + n, n > 300);
        assertTrue("이펙트는 용사 둘레에만: " + x0 + "~" + x1, x1 - x0 < 1080 / 3);
        assertTrue("불씨가 몸 높이까지 오른다: " + y0 + "~" + y1, y1 - y0 > 294 / 4);
        // 무늬 16가지를 한 장에 (용사 둘레만 잘라서)
        int cw = Math.min(1080, (x1 - x0) + 160), cx = Math.max(0, Math.min(1080 - cw, (x0 + x1) / 2 - cw / 2));
        String[] all = {"flames", "rage", "frost", "sparks", "halo", "smoke", "leaves", "stars", "drips", "wind", "runes", "shield", "feathers", "quake", "coins", "glyphs"};
        Bitmap sheet = Bitmap.createBitmap(cw * 8, 294 * 2, Bitmap.Config.ARGB_8888);
        Canvas sc = new Canvas(sheet);
        for (int i = 0; i < all.length; i++) {
            f.setFxKind = all[i];
            Bitmap b = render(f, FieldRenderer.STRIP, 1080, 294);
            sc.drawBitmap(Bitmap.createBitmap(b, cx, 0, cw, 294), (i % 8) * cw, (i / 8) * 294, null);
        }
        save(sheet, "field-set-fx-all.png");
        // 쓰러지면 · 자는 동안은 이펙트가 꺼진다
        f.setFxKind = kind;
        f.hero.state = "faint";
        Bitmap faint = render(f, FieldRenderer.STRIP, 1080, 294);
        f.setFxKind = null;
        assertTrue(samePixels(faint, render(f, FieldRenderer.STRIP, 1080, 294)));
    }

    /** 일정 링크: 웹 주소(http · https)만 브라우저로 열고, 다른 스킴은 열지 않는다 */
    @Test
    public void webLinksOpenOnlyWebUrls() {
        assertNull(WebLinks.viewIntent(null));
        assertNull(WebLinks.viewIntent("  "));
        assertNull(WebLinks.viewIntent("javascript:alert(1)"));
        assertNull(WebLinks.viewIntent("file:///sdcard/secret.txt"));
        assertNull(WebLinks.viewIntent("intent://scan/#Intent;scheme=zxing;end"));
        assertNull(WebLinks.viewIntent("content://com.example/1"));
        assertNull(WebLinks.viewIntent("naver.com"));
        assertNull(WebLinks.viewIntent("https://"));
        Intent i = WebLinks.viewIntent(" https://www.example.com/meet?id=7 ");
        assertNotNull(i);
        assertEquals(Intent.ACTION_VIEW, i.getAction());
        assertTrue(i.hasCategory(Intent.CATEGORY_BROWSABLE));
        assertTrue((i.getFlags() & Intent.FLAG_ACTIVITY_NEW_TASK) != 0);
        assertEquals("https://www.example.com/meet?id=7", i.getDataString());
        assertNotNull(WebLinks.viewIntent("HTTP://EXAMPLE.COM/"));

        Application app = (Application) ctx;
        assertFalse(WebLinks.open(ctx, "javascript:alert(1)"));
        assertNull(Shadows.shadowOf(app).getNextStartedActivity());
        assertTrue(WebLinks.open(ctx, "https://example.com/study"));
        Intent started = Shadows.shadowOf(app).getNextStartedActivity();
        assertNotNull(started);
        assertEquals(Intent.ACTION_VIEW, started.getAction());
        assertEquals("https://example.com/study", started.getDataString());
        // 브라우저 앱이 없으면 false (앱이 죽지 않는다)
        Shadows.shadowOf(app).checkActivities(true);
        assertFalse(WebLinks.open(ctx, "https://example.com/none"));
    }

    /** 안 보이는 동안의 사냥은 앱 엔진이 시간으로 계산한다: 필드는 화면에서 사냥한 시간(visSec)과 그동안 잡은 수만 보낸다 */
    @Test
    public void reportsVisibleHuntSecondsOnly() throws Exception {
        Field f = field();
        f.take();
        assertTrue(f.huntingNow());
        run(f, 10_000); // 10초
        JSONObject rep = f.take().getJSONObject("report");
        assertTrue("visSec " + rep, rep.getInt("visSec") >= 9 && rep.getInt("visSec") <= 11);
        assertFalse(rep.has("idle"));
        assertFalse(rep.has("rate"));
        // 1시간 동안 아무 화면도 안 그림 → 필드는 따로 세지 않는다 (엔진 몫)
        Field.wallOffset += 3600_000L;
        up += 50;
        f.advance(up);
        rep = f.take().getJSONObject("report");
        assertTrue(rep.getInt("visSec") <= 1);
        assertTrue(rep.getInt("fieldKills") <= 2);
        // 여관에 있으면 (사냥 중 아님) 시간도 세지 않는다
        f.startInn();
        f.take();
        run(f, 5000);
        assertEquals(0, f.take().getJSONObject("report").getInt("visSec"));
    }

    @Test
    public void security_report_has_all_flags_and_never_crashes() throws Exception {
        JSONObject r = Security.report(ctx);
        // 모든 신호가 들어 있고 불리언이다
        for (String k : new String[]{"signatureTrusted", "debuggable", "debuggerAttached", "emulator", "rooted", "tampered"}) {
            assertTrue("missing " + k, r.has(k));
            r.getBoolean(k);
        }
        // 서명 점검은 예외 없이 불리언을 돌려주고, 해시는 빈 문자열이거나 64자리 소문자 16진
        Security.signatureTrusted(ctx);
        String sig = Security.signatureSha256(ctx);
        assertTrue(sig.isEmpty() || sig.matches("[0-9a-f]{64}"));
    }
}
