package com.calendarrpg.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Random;

/**
 * 하나뿐인 필드(용사가 사는 세계). 앱 아래 필드화면 · 라이브 배경화면 · 화면 위 용사 · 홈 위젯이
 * 모두 이 한 세계를 그린다. 앱 안에서 하나만 존재하고(싱글턴), 보이는 화면이 시간을 흘려 보낸다.
 * 규칙은 Windows 작업표시줄 사냥 화면(battle.js)과 같다: 슬라임 사냥, 쓰러지면 여관, 던전·레이드는 걸어가서 싸움.
 * 단위는 도트. x = 0..W, y = 땅에서의 높이(위로 +).
 */
final class Field {
    static final int W = 216;
    static final int H = 56;
    private static final float GRAVITY = 560f;
    private static final float HERO_SPEED = 30f;
    private static final float RUN_SPEED = 80f;
    static final float ROAD_SPEED = 42f;
    private static final float INN_REGEN = 0.04f;
    // 보스 동작 시간표 (desktop/src/core/boss-moves.js 의 BOSS_MOVE 와 같다)
    static final int MOVE_FIRST = 3, MOVE_EVERY = 4, SKILL_FIRST = 7, SKILL_EVERY = 12;
    static final float ATK_DUR = 0.8f, ATK_HIT = 0.4f, ATK_PCT = 0.04f;
    static final float SKILL_DUR = 1.8f, SKILL_CAST = 0.7f, SKILL_HIT = 1.1f, SKILL_PCT = 0.09f;
    /** 보스 공격으로 용사 체력은 최대의 30% 아래로 내려가지 않는다 (막기) */
    static final float HP_FLOOR = 0.3f;
    static final int[] RAINBOW = {0xffff4d6d, 0xffff9f43, 0xffffd447, 0xff6fdc8c, 0xff4aa8ff, 0xffc07bff};
    static final String PREF_STATE = "field_state";
    static final String PREF_SETUP = "field_setup";
    static final String PREF_ACTIVITY = "field_activity";
    static final String PREF_REPORT = "field_report";

    /* ── 상태 ─────────────────────────────── */

    static final class Hero {
        float x = W * 0.5f, y, vx, vy, t, anim, invuln, atkCd, hitFlash, chew, buff, lastHit = -99, wanderX = -1, wanderT = 2, hp;
        int face = -1;
        String state = "idle";
        boolean walking, run, sit, hidden, hitDone;
        Chest chest;
    }

    static final class Slime {
        float x, y, vx, vy, t, hopT, squash, stretch, flash, lastHurt = -99, deadT, hp, maxHp, atk, def;
        int face, size;
        String color, kind;
        boolean onGround = true, entered, dead;
    }

    static final class Coin {
        float x, y, vx, vy, t;
        int f;
        boolean magnet, done;
    }

    static final class Chest {
        float x, y = H + 8, vy, t, openT;
        boolean landed;
        String state = "closed", slot = "weapon", weaponType = "", rarity = "common", name = "";
    }

    static final class Part {
        float x, y, vx, vy, t, life;
        int color, size = 1;
        boolean grav, twinkle, puff;
    }

    static final class Txt {
        String text;
        float x, y, vy, t, life;
        int color, scale;
    }

    static final class Lbl {
        String text;
        float x, y, vy, t, life, size = 1;
        int color;
    }

    static final class Seq {
        String kind, phase = "";
        float t, dur, scroll, signX, gateX, until, wt, wx = -1, cx, off;
        /** 던전 가는 길: 용사 자리에서 오른쪽 무대 자리로 미끄러져 간다 */
        Panel from, to;
        int dir = 1, z = -1, bite = -1, puff = -1;
        boolean said, b1, b2, served;
    }

    static final class Panel {
        float x0, w, h;
        float x1() { return x0 + w; }
    }

    static final class Npc {
        float x, home;
        int face = 1;
        boolean walk, carry;
    }

    static final class Ally {
        JSONObject gear;
        float x, tx, delay, phase, atkT, swing, hit;
        boolean walk;
    }

    /** 보스의 고유 스킬 (boss-moves.js 와 같은 모양) */
    static final class Skill {
        String name = "", fx = "orb", shape = "";
        int color = Color.WHITE, n = 1;
        boolean big, rainbow;
    }

    /** 지금 하는 보스 동작 (공격 또는 스킬) */
    static final class Move {
        boolean skill, hitDone, landed;
        int idx, sec;
        Skill def;
    }

    /** 보스 그림 위치 · 모양 */
    static final class Pose {
        int dx, dy;
        String frame = "idle";
    }

    static final class GemFx {
        String key;
        float x, y, vy, t;
    }

    static final class Place {
        String kind, key, name, gate, monster = "green", bossColor = "green", bossName = "";
        int skyTop, skyBottom, ground, accent;
        String[] gems = {"ruby"};
        long arriveAt, startAt, endsAt;
        float T, fromSec, hp, left, bossX, deadT, hurt, extra;
        float[] perSec = new float[0];
        float[][] top2 = new float[0][];
        /** 그 초의 큰 피해 둘 중 내 것 (0 · 1, 없으면 -1): 내 피해 숫자는 흰색 */
        int[] topMine = new int[0];
        boolean boss, crown, horns, dead;
        int lastSec = -1;
        List<JSONObject> allies = new ArrayList<>();
        /** 보스 앞 자리 · 내 첫 공격 시각 · 무대에 들어가는 시각 */
        float spot;
        long hitAt, enterAt;
        int moveSec = -1;
        Move move;
        Skill[] skills = new Skill[0];
        /** 요일 던전: 보석이 나오는 때 (정산과 같은 계산) */
        long[] dropAt = new long[0];
        String[] dropGem = new String[0];
        int dropIdx;
    }

    private static Field instance;
    /** 테스트에서 시간을 앞당길 때 (실제 시각 + 이 값) */
    static volatile long wallOffset;

    /** 지금 시각 (던전 · 레이드 · 보스 시간표는 앱과 같은 실제 시각을 쓴다) */
    static long wall() {
        return System.currentTimeMillis() + wallOffset;
    }

    static synchronized Field get(Context c) {
        if (instance == null) instance = new Field(c.getApplicationContext());
        return instance;
    }

    /** 테스트용 */
    static synchronized void reset() {
        instance = null;
    }

    final Context ctx;
    final Random rnd = new Random();

    // 앱이 보내는 용사 정보
    int maxHp = 100, atk = 8, def = 2, level = 1, coinsLeft = 60, spawnMaxAlive = 2, kingEvery = 20;
    float crit = 0.05f, critMult = 1.8f, spawnMin = 6, spawnMax = 12;
    String name = "용사", chatter = "오늘도 힘내요!";
    JSONObject gear = new JSONObject();

    // 세계
    String scene = "field";
    String room;
    Seq seq;
    Panel panel;
    Npc npc;
    float[] food;
    boolean bandage;
    Place place;
    String actKey;
    long pendingReturnAt;
    Place pendingReturn;
    JSONObject lastResult;
    long lastResultAt;
    final Hero hero = new Hero();
    final List<Slime> slimes = new ArrayList<>();
    final List<Coin> coins = new ArrayList<>();
    final List<Chest> chests = new ArrayList<>();
    final List<Part> parts = new ArrayList<>();
    final List<Txt> texts = new ArrayList<>();
    final List<Lbl> labels = new ArrayList<>();
    final List<Ally> allies = new ArrayList<>();
    final List<GemFx> gemFx = new ArrayList<>();
    String bubble;
    float bubbleT, bubbleLife;
    float time, spawnT = 2.5f, shake, flash, fade, chatterT = 40;
    int flashColor = Color.WHITE;
    Float fadeCx;
    int kills, nextKing = 20;

    // 앱에 알릴 사냥 기록
    int rKills, rKings, rCoins, rFaints, rDgKills;
    private long last;
    private long lastSave;

    /** 지금 필드를 크게 보여 주는 화면. 화면 위 용사는 앱 · 라이브 배경화면이 안 보일 때만 나온다 (필드화면은 하나) */
    static volatile boolean appShowing;
    static final java.util.concurrent.atomic.AtomicInteger wallpaperShowing = new java.util.concurrent.atomic.AtomicInteger();

    static boolean overlayShouldHide() {
        return appShowing || wallpaperShowing.get() > 0;
    }

    private Field(Context c) {
        ctx = c;
        try { gear.put("weapon", "common"); } catch (Exception ignored) { }
        loadSetup();
        hero.hp = maxHp;
        restore();
        loadActivity();
    }

    /* ── 시간 ─────────────────────────────── */

    /** 보이는 화면이 그리기 전에 부른다. 여러 화면이 불러도 같은 시각이면 한 번만 흐른다 */
    synchronized void advance(long nowMs) {
        if (last == 0) { last = nowMs; return; }
        long gap = nowMs - last;
        if (gap <= 0) return;
        last = nowMs;
        if (gap > 3000) catchUp(gap / 1000f);
        float rem = Math.min(gap / 1000f, 0.25f);
        while (rem > 0.0001f) {
            float dt = Math.min(0.05f, rem);
            step(dt);
            rem -= dt;
        }
        if (nowMs - lastSave > 5000) { lastSave = nowMs; save(); }
    }

    /** 장면 이름 (위젯이 따라 그릴 단위) */
    synchronized String sceneSig() {
        if ("inn".equals(scene)) return "inn:" + room + (food != null ? ":eat" : hero.state.equals("sleep") ? ":sleep" : "");
        if ("dungeon".equals(scene) && place != null) return "dungeon:" + place.kind + (place.dead ? ":down" : "");
        return scene;
    }

    /** 아무도 안 보는 동안 지난 시간: 여관 회복은 시간만큼, 사냥터는 정리 */
    private void catchUp(float sec) {
        if (seq != null && "inn".equals(seq.kind) && ("wake".equals(seq.phase) || "rest".equals(seq.phase))) {
            hero.hp = Math.min(maxHp, hero.hp + maxHp * INN_REGEN * sec);
        } else if ("field".equals(scene) && seq == null) {
            slimes.clear();
            coins.clear();
            if (hero.state.equals("faint")) startInn();
        }
        time += Math.min(sec, 5);
    }

    private void step(float dt) {
        time += dt;
        updateHero(dt);
        updateSlimes(dt);
        if ("field".equals(scene)) {
            updateCoins(dt);
            updateChests(dt);
        }
        updateGemFx(dt);
        updateFx(dt);
        spawnLogic(dt);
        activityLogic();
        dropStep();
        chatterLogic(dt);
    }

    /* ── 도우미 ─────────────────────────────── */

    float rand(float a, float b) { return a + rnd.nextFloat() * (b - a); }
    int randi(int a, int b) { return a + rnd.nextInt(b - a + 1); }
    static float clamp(float v, float a, float b) { return Math.max(a, Math.min(b, v)); }

    float[] bounds() {
        if (panel != null && !"field".equals(scene)) return new float[]{panel.x0 + 8, panel.x1() - 8};
        return new float[]{8, W - 8};
    }

    void addText(String text, float x, float y, int color, int scale, float vy, float life, float delay) {
        Txt t = new Txt();
        t.text = text; t.x = x; t.y = y; t.color = color; t.scale = scale; t.vy = vy; t.life = life; t.t = -delay;
        texts.add(t);
        if (texts.size() > 50) texts.remove(0);
    }

    void addText(String text, float x, float y, int color, int scale) { addText(text, x, y, color, scale, 22, 1f, 0); }

    void addLabel(String text, float x, float y, int color, float life, float size) {
        Lbl l = new Lbl();
        l.text = text; l.x = x; l.y = y; l.color = color; l.life = life; l.vy = 6; l.size = size;
        labels.add(l);
        if (labels.size() > 12) labels.remove(0);
    }

    void burst(float x, float y, int color, int n, float speed, float up, float life, int size) {
        for (int i = 0; i < n; i++) {
            Part p = new Part();
            p.x = x; p.y = y; p.vx = rand(-speed, speed); p.vy = rand(up * 0.4f, up * 1.2f); p.life = rand(life * 0.6f, life);
            p.color = color; p.size = size; p.grav = true;
            parts.add(p);
        }
        trimParts();
    }

    void sparkle(float x, float y, int color, int n) {
        for (int i = 0; i < n; i++) {
            Part p = new Part();
            p.x = x + rand(-10, 10); p.y = y + rand(0, 14); p.vx = rand(-8, 8); p.vy = rand(14, 34); p.life = rand(0.6f, 1.2f);
            p.color = color; p.twinkle = true;
            parts.add(p);
        }
        trimParts();
    }

    void dust(float x, int n) {
        for (int i = 0; i < n; i++) {
            Part p = new Part();
            p.x = x + rand(-3, 3); p.y = 1; p.vx = rand(-25, 25); p.vy = rand(5, 18); p.life = rand(0.25f, 0.45f);
            p.color = Color.argb(140, 230, 230, 240);
            parts.add(p);
        }
        trimParts();
    }

    /** 다리 뒤 구름먼지 */
    void dustCloud(float x, int dir) {
        Part p = new Part();
        p.x = x - dir * rand(3, 6); p.y = rand(0, 2); p.vx = -dir * rand(12, 30); p.vy = rand(3, 10); p.life = rand(0.45f, 0.8f);
        p.color = Color.argb(205, 236, 236, 246); p.size = randi(2, 3); p.puff = true;
        parts.add(p);
        trimParts();
    }

    private void trimParts() {
        while (parts.size() > 260) parts.remove(0);
    }

    void say(String text, float life) {
        bubble = text;
        bubbleT = 0;
        bubbleLife = life;
    }

    void setState(String s) {
        hero.state = s;
        hero.t = 0;
    }

    static String josaRo(String w) {
        if (w == null || w.isEmpty()) return "로";
        char c = w.charAt(w.length() - 1);
        if (c < 0xac00 || c > 0xd7a3) return "로";
        int jong = (c - 0xac00) % 28;
        return jong == 0 || jong == 8 ? "로" : "으로";
    }

    /* ── 사냥 ─────────────────────────────── */

    private void spawnSlime(boolean forceKing) {
        String color = "green";
        String kind = "normal";
        float[] b = bounds();
        if ("dungeon".equals(scene) && place != null) {
            color = place.monster;
        } else if (forceKing) {
            kind = "king";
            color = level < 5 ? "green" : level < 10 ? "blue" : level < 15 ? "red" : "purple";
        } else {
            float r = rnd.nextFloat();
            if (r < 0.04f) { kind = "metal"; color = "metal"; } else if (r < 0.08f) { kind = "gold"; color = "gold"; } else {
                List<String> pool = new ArrayList<>();
                pool.add("green"); pool.add("green");
                if (level >= 3) { pool.add("blue"); pool.add("blue"); }
                if (level >= 6) { pool.add("red"); pool.add("red"); }
                if (level >= 10) pool.add("purple");
                color = pool.get(rnd.nextInt(pool.size()));
            }
        }
        float thp = 1, tatk = 1;
        switch (color) {
            case "blue": thp = 1.4f; tatk = 1.1f; break;
            case "red": thp = 1.2f; tatk = 1.5f; break;
            case "purple": thp = 1.8f; tatk = 1.3f; break;
            case "metal": tatk = 0.8f; break;
            default: break;
        }
        Slime s = new Slime();
        s.size = "king".equals(kind) ? 2 : 1;
        s.hp = Math.round((16 + 8 * level) * thp * ("king".equals(kind) ? 6 : 1));
        if ("metal".equals(kind)) s.hp = 4 + level / 3f;
        boolean fromLeft = !"dungeon".equals(scene) && rnd.nextBoolean();
        s.x = fromLeft ? b[0] - 20 * s.size : b[1] + 20 * s.size;
        s.face = fromLeft ? 1 : -1;
        s.color = color;
        s.kind = kind;
        s.maxHp = s.hp;
        s.atk = (3 + 1.4f * level) * tatk * ("king".equals(kind) ? 1.6f : 1);
        s.def = level * 0.4f;
        s.hopT = rand(0.2f, 0.8f);
        slimes.add(s);
        if ("king".equals(kind)) {
            shake = Math.max(shake, 2);
            addText("KING!", fromLeft ? 30 : W - 30, 26, 0xffffd447, 2);
        }
    }

    private float[] rollHeroDamage(float mult) {
        boolean c = rnd.nextFloat() < crit;
        float amount = atk * rand(0.85f, 1.15f) * (c ? critMult : 1) * mult;
        return new float[]{amount, c ? 1 : 0};
    }

    private void heroStrike() {
        boolean hit = false;
        for (Slime s : slimes) {
            if (s.dead) continue;
            float dx = (s.x - hero.x) * hero.face;
            if (dx > -6 && dx < 22 + s.size * 8 && Math.abs(s.y - hero.y) < 14 * s.size) {
                damageSlime(s, rollHeroDamage(1), hero.face);
                hit = true;
            }
        }
        if (hit) shake = Math.max(shake, 0.5f);
    }

    void damageSlime(Slime s, float[] roll, int dir) {
        boolean c = roll[1] > 0;
        int dmg = "metal".equals(s.kind) ? (c ? 2 : 1) : Math.max(1, Math.round(roll[0] - s.def * 0.5f));
        s.hp -= dmg;
        s.flash = 0.12f;
        s.lastHurt = time;
        s.vx = dir * ("king".equals(s.kind) ? 40 : 95);
        s.vy = "king".equals(s.kind) ? 55 : 105;
        s.onGround = false;
        addText(c ? dmg + "!" : String.valueOf(dmg), s.x + rand(-3, 3), s.y + 12 * s.size + 2, c ? 0xffffd447 : Color.WHITE, c ? 2 : 1);
        if (c) {
            shake = Math.max(shake, 3);
            burst(s.x, s.y + 6 * s.size, Color.WHITE, 6, 60, 60, 0.35f, 1);
        }
        if (s.hp <= 0) killSlime(s);
    }

    private void killSlime(Slime s) {
        s.dead = true;
        s.deadT = 0;
        int main = slimeMain(s.color);
        burst(s.x, s.y + 5 * s.size, main, 10 * s.size, 70 * s.size, 110, 0.7f, s.size);
        kills += 1;
        if ("dungeon".equals(scene) && place != null) {
            // 던전에서는 동전 대신 반짝임. 보석은 정해진 때(정산과 같은 계산)에 따로 나온다
            sparkle(s.x, s.y + 6, Color.WHITE, 4);
            rKills += 1;
            if (!place.boss) rDgKills += 1;
            return;
        }
        int n = "king".equals(s.kind) ? randi(10, 14) : "metal".equals(s.kind) ? randi(5, 8) : "gold".equals(s.kind) ? randi(4, 6) : randi(1, 2);
        for (int i = 0; i < n; i++) {
            Coin c = new Coin();
            c.x = s.x; c.y = s.y + 6; c.vx = rand(-45, 45); c.vy = rand(90, 150); c.f = randi(0, 1);
            coins.add(c);
        }
        rKills += 1;
        if ("king".equals(s.kind)) {
            rKings += 1;
            shake = Math.max(shake, 5);
            addText("KING DOWN!", s.x, s.y + 30, 0xffffd447, 2, 22, 1.6f, 0);
        }
    }

    static int slimeMain(String color) {
        switch (color) {
            case "blue": return 0xff55a9ff;
            case "red": return 0xffff6d6d;
            case "purple": return 0xffb884ff;
            case "metal": return 0xffcfd6e0;
            case "gold": return 0xffffd447;
            case "amber": return 0xffffb35c;
            case "poison": return 0xff9be15d;
            case "frost": return 0xffc8f1ff;
            case "abyss": return 0xff2d3f7a;
            case "shadow": return 0xff3a2a52;
            default: return 0xff62d46f;
        }
    }

    void hitHero(Slime s) {
        float raw = s.atk * rand(0.8f, 1.2f);
        int dmg = Math.max(1, Math.round((raw * 100) / (100 + def * 4)));
        hero.hp -= dmg;
        hero.lastHit = time;
        hero.invuln = 1f;
        hero.hitFlash = 0.1f;
        int dir = (int) Math.signum(hero.x - s.x);
        if (dir == 0) dir = -s.face == 0 ? 1 : -s.face;
        boolean king = "king".equals(s.kind);
        hero.vx = dir * (king ? 170 : 125);
        hero.vy = king ? 150 : 120;
        hero.face = -dir;
        s.vx = -dir * 45;
        s.vy = 60;
        s.onGround = false;
        setState("hurt");
        addText(String.valueOf(dmg), hero.x + rand(-2, 2), hero.y + 24, 0xffff4d6d, king ? 2 : 1);
        shake = Math.max(shake, king ? 4 : 2);
        dust(hero.x, 5);
        if (hero.hp <= 0) {
            hero.hp = 0;
            setState("faint");
            hero.vx = dir * 60;
            rFaints += 1;
            addLabel("쓰러졌다…", hero.x, 26, 0xffff8fa3, 2.2f, 1);
        }
    }

    private void updateHero(float dt) {
        Hero h = hero;
        h.t += dt;
        h.anim += dt;
        h.invuln = Math.max(0, h.invuln - dt);
        h.atkCd = Math.max(0, h.atkCd - dt);
        h.hitFlash = Math.max(0, h.hitFlash - dt);
        h.chew = Math.max(0, h.chew - dt);
        h.vy -= GRAVITY * dt;
        h.y += h.vy * dt;
        if (h.y <= 0) { h.y = 0; h.vy = 0; }
        h.x += h.vx * dt;
        if (h.y == 0) h.vx *= (float) Math.exp(-8 * dt);
        if (Math.abs(h.vx) < 1) h.vx = 0;
        float[] b = bounds();
        h.x = clamp(h.x, b[0], b[1]);
        h.walking = false;
        if ("faint".equals(h.state) && seq == null) { if (h.t > 2.2f) startInn(); return; }
        if (seq != null) { stepSeq(dt); return; }
        if ("dungeon".equals(scene) && place != null && place.boss) { bossStep(dt); return; }
        if ("hurt".equals(h.state)) { if (h.t > 0.4f && h.y == 0) setState("idle"); return; }
        if ("attack".equals(h.state)) {
            if (!h.hitDone && h.t >= 0.12f) { h.hitDone = true; heroStrike(); }
            if (h.t >= 0.36f) setState("idle");
            return;
        }
        if ("open".equals(h.state)) {
            if (h.t >= 0.45f) {
                if (h.chest != null) openChest(h.chest);
                h.chest = null;
                setState("cheer");
                h.vy = 110;
            }
            return;
        }
        if ("cheer".equals(h.state)) { if (h.t >= 0.7f && h.y == 0) setState("idle"); return; }
        if (time - h.lastHit > 5 && h.hp < maxHp) h.hp = Math.min(maxHp, h.hp + maxHp * 0.03f * dt);
        Float tx = null;
        Chest chest = null;
        if ("field".equals(scene)) for (Chest c : chests) if ("closed".equals(c.state) && c.landed) { chest = c; break; }
        if (chest != null) {
            if (Math.abs(chest.x - h.x) < 7) {
                h.face = chest.x >= h.x ? 1 : -1;
                h.chest = chest;
                chest.state = "opening";
                setState("open");
                return;
            }
            tx = chest.x;
        } else {
            Slime target = null;
            float bd = Float.MAX_VALUE;
            for (Slime s : slimes) {
                if (s.dead || !s.entered) continue;
                float d = Math.abs(s.x - h.x);
                if (d < bd) { bd = d; target = s; }
            }
            if (target != null) {
                float dx = target.x - h.x;
                float reach = 14 + target.size * 6;
                h.face = dx >= 0 ? 1 : -1;
                if (Math.abs(dx) <= reach) {
                    if (h.atkCd <= 0 && h.y == 0) {
                        setState("attack");
                        h.hitDone = false;
                        h.atkCd = 0.75f;
                        return;
                    }
                } else {
                    tx = target.x - Math.signum(dx) * (reach - 4);
                }
            } else {
                h.wanderT -= dt;
                if (h.wanderT <= 0) {
                    h.wanderX = rnd.nextFloat() < 0.65f ? rand(b[0], b[1]) : -1;
                    h.wanderT = rand(3, 8);
                }
                if (h.wanderX >= 0) tx = h.wanderX;
            }
        }
        if (tx != null && Math.abs(tx - h.x) > 2 && Math.abs(h.vx) < 25) {
            int dir = (int) Math.signum(tx - h.x);
            h.face = dir;
            h.x = clamp(h.x + dir * HERO_SPEED * dt, b[0], b[1]);
            h.walking = true;
        }
    }

    private void updateSlimes(float dt) {
        float[] b = bounds();
        for (Slime s : slimes) {
            s.t += dt;
            s.flash = Math.max(0, s.flash - dt);
            if (s.dead) { s.deadT += dt; continue; }
            s.vy -= GRAVITY * dt;
            s.y += s.vy * dt;
            s.x += s.vx * dt;
            if (s.y <= 0) {
                if (!s.onGround) {
                    s.onGround = true;
                    s.squash = 0.12f;
                    if ("king".equals(s.kind)) { shake = Math.max(shake, 2); dust(s.x, 6); }
                }
                s.y = 0;
                s.vy = 0;
                s.vx *= (float) Math.exp(-12 * dt);
            } else {
                s.onGround = false;
            }
            s.squash = Math.max(0, s.squash - dt);
            s.stretch = Math.max(0, s.stretch - dt);
            if (s.entered) s.x = clamp(s.x, b[0] - 2, b[1] + 2);
            else if (s.x > b[0] && s.x < b[1]) s.entered = true;
            s.hopT -= dt;
            if (s.onGround && s.hopT <= 0 && time - s.lastHurt > 0.35f) {
                int dir = (int) Math.signum(hero.x - s.x);
                if (dir == 0) dir = 1;
                if (!s.entered) dir = s.x < b[0] ? 1 : -1;
                else if ("metal".equals(s.kind)) dir = -dir;
                else if ("faint".equals(hero.state)) dir = rnd.nextBoolean() ? -1 : 1;
                s.face = dir;
                boolean king = "king".equals(s.kind);
                s.vx = dir * rand(28, 46) * (king ? 0.75f : 1);
                s.vy = rand(95, 130) * (king ? 0.9f : 1);
                s.onGround = false;
                s.stretch = 0.15f;
                s.hopT = king ? rand(1.6f, 2.4f) : rand(0.8f, 1.5f);
            }
            if ("field".equals(scene) && seq == null && !"faint".equals(hero.state) && hero.invuln <= 0 && s.entered
                    && Math.abs(s.x - hero.x) < 5 + s.size * 6 && Math.abs(s.y - hero.y) < 9 * s.size) {
                hitHero(s);
            }
        }
        Iterator<Slime> it = slimes.iterator();
        while (it.hasNext()) { Slime s = it.next(); if (s.dead && s.deadT > 0.25f) it.remove(); }
    }

    private void updateCoins(float dt) {
        for (Coin c : coins) {
            c.t += dt;
            float dx = hero.x - c.x;
            float dy = hero.y + 10 - c.y;
            if (c.t > 0.7f && (Math.abs(dx) < 40 || c.t > 4)) c.magnet = true;
            if (c.magnet) {
                float d = (float) Math.max(1, Math.hypot(dx, dy));
                float sp = 120 + c.t * 50;
                c.x += dx / d * sp * dt;
                c.y += dy / d * sp * dt;
                if (d < 5) {
                    c.done = true;
                    if (coinsLeft > 0) {
                        coinsLeft -= 1;
                        rCoins += 1;
                        addText("+1G", hero.x + rand(-4, 4), hero.y + 22, 0xffffd447, 1, 18, 0.8f, 0);
                    }
                }
            } else {
                c.vy -= GRAVITY * dt;
                c.y += c.vy * dt;
                c.x += c.vx * dt;
                if (c.y <= 0) {
                    c.y = 0;
                    c.vy = Math.abs(c.vy) > 40 ? -c.vy * 0.45f : 0;
                    c.vx *= 0.6f;
                }
            }
        }
        Iterator<Coin> it = coins.iterator();
        while (it.hasNext()) if (it.next().done) it.remove();
    }

    void spawnChest(JSONObject item) {
        Chest c = new Chest();
        c.x = clamp(hero.x + rand(-34, 34), 14, W - 14);
        c.slot = item.optString("slot", "weapon");
        c.weaponType = item.optString("weaponType", "");
        c.rarity = item.optString("rarity", "common");
        c.name = item.optString("name", "");
        chests.add(c);
    }

    private void updateChests(float dt) {
        for (Chest c : chests) {
            c.t += dt;
            if (!c.landed) {
                c.vy -= GRAVITY * 0.8f * dt;
                c.y += c.vy * dt;
                if (c.y <= 0) {
                    c.y = 0;
                    if (c.vy < -70) { c.vy = -c.vy * 0.3f; dust(c.x, 6); shake = Math.max(shake, 1.5f); } else { c.vy = 0; c.landed = true; }
                }
            }
            if ("opened".equals(c.state)) c.openT += dt;
        }
        Iterator<Chest> it = chests.iterator();
        while (it.hasNext()) { Chest c = it.next(); if ("opened".equals(c.state) && c.openT > 3.8f) it.remove(); }
    }

    static int rarityColor(String r) {
        switch (r) {
            case "rare": return 0xff4aa8ff;
            case "epic": return 0xffc07bff;
            case "legendary": return 0xffffb52e;
            default: return 0xffd6dae2;
        }
    }

    private void openChest(Chest c) {
        c.state = "opened";
        c.openT = 0;
        int col = rarityColor(c.rarity);
        sparkle(c.x, 8, col, "legendary".equals(c.rarity) ? 30 : 14);
        burst(c.x, 10, col, 12, 50, 120, 0.8f, 1);
        addLabel(c.name, c.x, 30, col, 3.2f, "legendary".equals(c.rarity) ? 1.2f : 1);
        if ("legendary".equals(c.rarity)) {
            flash = 0.55f; flashColor = 0xffffe9a8; shake = Math.max(shake, 6);
            addText("LEGENDARY!", c.x, 36, 0xffffb52e, 2, 4, 2.2f, 0);
        } else if ("epic".equals(c.rarity)) {
            flash = 0.25f; flashColor = 0xffe3c9ff;
            addText("EPIC!", c.x, 36, 0xffc07bff, 2, 4, 1.8f, 0);
        }
    }

    private void updateFx(float dt) {
        Iterator<Part> pi = parts.iterator();
        while (pi.hasNext()) {
            Part p = pi.next();
            p.t += dt;
            if (p.grav) p.vy -= GRAVITY * 0.7f * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.grav && p.y < 0) { p.y = 0; p.vy *= -0.3f; p.vx *= 0.5f; }
            if (p.t >= p.life) pi.remove();
        }
        Iterator<Txt> ti = texts.iterator();
        while (ti.hasNext()) {
            Txt t = ti.next();
            t.t += dt;
            if (t.t > 0) t.y += t.vy * dt * (1 - t.t / t.life);
            if (t.t >= t.life) ti.remove();
        }
        Iterator<Lbl> li = labels.iterator();
        while (li.hasNext()) {
            Lbl l = li.next();
            l.t += dt;
            if (l.t > 0) l.y += l.vy * dt;
            if (l.t >= l.life) li.remove();
        }
        if (bubble != null) { bubbleT += dt; if (bubbleT > bubbleLife) bubble = null; }
        shake = Math.max(0, shake - dt * 25);
        flash = Math.max(0, flash - dt * 1.4f);
    }

    private void spawnLogic(float dt) {
        spawnT -= dt;
        if (spawnT > 0 || "faint".equals(hero.state) || seq != null) return;
        if ("dungeon".equals(scene)) {
            int alive = 0;
            for (Slime s : slimes) if (!s.dead) alive++;
            if (place != null && !place.boss && alive < 2) spawnSlime(false);
            spawnT = rand(1.2f, 2.2f);
            return;
        }
        if (!"field".equals(scene)) return;
        int alive = 0;
        boolean kingAlive = false;
        for (Slime s : slimes) if (!s.dead) { alive++; if ("king".equals(s.kind)) kingAlive = true; }
        if (kills > 0 && kills >= nextKing && !kingAlive) {
            spawnSlime(true);
            nextKing = kills + kingEvery;
        } else if (alive < spawnMaxAlive) {
            spawnSlime(false);
        }
        spawnT = rand(spawnMin, spawnMax);
    }

    private void chatterLogic(float dt) {
        chatterT -= dt;
        if (chatterT > 0) return;
        chatterT = rand(200, 320);
        if (!"faint".equals(hero.state) && "field".equals(scene) && seq == null && chatter != null && !chatter.isEmpty()) say(chatter, 5);
    }

    private void updateGemFx(float dt) {
        Iterator<GemFx> it = gemFx.iterator();
        while (it.hasNext()) {
            GemFx g = it.next();
            g.t += dt;
            g.y += g.vy * dt;
            g.vy -= 40 * dt;
            if (g.t >= 1.1f) it.remove();
        }
        if (hero.buff > 0) {
            hero.buff -= dt;
            if (rnd.nextFloat() < dt * 10) sparkle(hero.x, 4, 0xffffd447, 1);
        }
    }

    /* ── 여관 ─────────────────────────────── */

    static float[] roomLayout(Panel r) {
        // bedX, bedW, doorX, wanderL, wanderR
        return new float[]{r.x0 + 6, 30, r.x1() - 16, r.x0 + 40, r.x1() - 22};
    }

    static float[] hallLayout(Panel r) {
        // counterX, keeperX, tableX, doorX, stairsX
        return new float[]{r.x0 + 6, r.x0 + 26, r.x0 + Math.round(r.w * 0.58f), r.x0 + 2, r.x1() - 16};
    }

    static Panel panelRect(float cx, float w, float h) {
        Panel p = new Panel();
        p.w = Math.min(W - 4, w);
        p.h = Math.min(H - 2, h);
        p.x0 = Math.round(Math.max(2, Math.min(W - p.w - 2, cx - p.w / 2)));
        return p;
    }

    void startInn() {
        seq = new Seq();
        seq.kind = "inn";
        seq.phase = "fadeOut";
        seq.cx = hero.x;
        fadeCx = hero.x;
        addLabel("여관으로 옮겨지는 중…", hero.x, 34, 0xffff8fa3, 1.6f, 1);
    }

    private void enterInnRoom() {
        clearField();
        scene = "inn";
        room = "room";
        panel = panelRect(seq.cx, 150, 48);
        fadeCx = panel.x0 + panel.w / 2;
        float[] L = roomLayout(panel);
        bandage = true;
        hero.hp = Math.max(1, Math.round(maxHp * 0.02f));
        hero.x = L[0] + L[1] / 2;
        hero.y = 0; hero.vx = 0; hero.vy = 0; hero.face = 1; hero.invuln = 0;
        setState("sleep");
    }

    private void clearField() {
        for (Slime s : slimes) if (!s.dead) burst(s.x, s.y + 5, slimeMain(s.color), 4, 40, 50, 0.4f, 1);
        slimes.clear();
        coins.clear();
    }

    private void next(String phase) {
        seq.phase = phase;
        seq.t = 0;
    }

    private boolean walkTo(float x, float speed, float dt) {
        float d = x - hero.x;
        if (Math.abs(d) <= 1) { hero.x = x; return true; }
        hero.face = d > 0 ? 1 : -1;
        hero.x += Math.signum(d) * Math.min(Math.abs(d), speed * dt);
        hero.walking = true;
        return false;
    }

    private boolean npcWalk(float x, float dt) {
        float d = x - npc.x;
        npc.walk = Math.abs(d) > 1;
        if (!npc.walk) { npc.x = x; return true; }
        npc.face = d > 0 ? 1 : -1;
        npc.x += Math.signum(d) * Math.min(Math.abs(d), 22 * dt);
        return false;
    }

    private void regen(float dt) {
        hero.hp = Math.min(maxHp, hero.hp + maxHp * INN_REGEN * dt);
    }

    private void stepSeq(float dt) {
        seq.t += dt;
        switch (seq.kind) {
            case "inn": stepInn(dt); break;
            case "dash": stepDash(dt); break;
            case "travel": stepTravel(dt); break;
            case "arrive":
                fade = Math.max(0, 1 - seq.t / 0.45f);
                if (seq.t >= 0.45f) { seq = null; fade = 0; }
                break;
            case "return": stepReturn(dt); break;
            default: seq = null;
        }
    }

    private void stepInn(float dt) {
        Seq q = seq;
        Hero h = hero;
        switch (q.phase) {
            case "fadeOut":
                fade = Math.min(1, q.t / 1f);
                if (q.t >= 1.1f) { enterInnRoom(); next("wake"); }
                return;
            case "wake": {
                fade = Math.max(0, 1 - q.t / 0.8f);
                int z = (int) Math.floor(q.t / 0.7f);
                if (z != q.z && q.t < 2.4f) { q.z = z; addText("Z", h.x + 8 + (z % 2) * 3, 16 + (z % 3), 0xffc8d4ff, 1, 9, 1.3f, 0); }
                if (q.t >= 1.7f && !q.said) { q.said = true; addLabel("여관에서 깨어났다…", h.x, 36, 0xffffe9a8, 2.4f, 1); }
                regen(dt);
                if (q.t >= 3.2f) { setState("idle"); h.x += 6; h.vy = 60; q.wx = -1; q.wt = 1.4f; next("rest"); }
                return;
            }
            case "rest": {
                regen(dt);
                float[] L = roomLayout(panel);
                q.wt -= dt;
                if (q.wt <= 0) { q.wx = q.wx < 0 || rnd.nextBoolean() ? rand(L[3], L[4]) : -1; q.wt = rand(2.4f, 4.6f); }
                if (q.wx >= 0) walkTo(q.wx, 10, dt);
                if (q.t > 2.5f && !q.b1) { q.b1 = true; say("아야야… 조금만 쉬자", 3); }
                if (q.t > 11 && !q.b2) { q.b2 = true; say("붕대 감으니 좀 낫네", 3); }
                if (h.hp >= maxHp) { h.hp = maxHp; say("다 나았다! 배고파~ 밥 먹으러 가자", 2.6f); next("toStairs"); }
                return;
            }
            case "toStairs":
                if (walkTo(roomLayout(panel)[2] + 5, 18, dt)) next("down");
                return;
            case "down":
                fade = Math.min(1, q.t / 0.45f);
                if (q.t >= 0.5f) {
                    room = "hall";
                    float[] L = hallLayout(panel);
                    h.x = L[4] + 6;
                    h.face = -1;
                    npc = new Npc();
                    npc.x = L[1];
                    npc.home = L[1];
                    food = null;
                    next("up");
                }
                return;
            case "up":
                fade = Math.max(0, 1 - q.t / 0.45f);
                if (q.t >= 0.45f) next("toTable");
                return;
            case "toTable": {
                float[] L = hallLayout(panel);
                if (walkTo(L[2] + 19, 20, dt)) { h.face = -1; h.sit = true; say("수프랑 고기 주세요!", 2.2f); next("order"); }
                return;
            }
            case "order": {
                float[] L = hallLayout(panel);
                if (q.t < 0.8f) return;
                if (!q.served) {
                    npc.carry = true;
                    if (npcWalk(L[2] - 14, dt)) {
                        q.served = true;
                        npc.carry = false;
                        food = new float[]{1, 1};
                        addLabel("맛있게 드세요~", npc.x, 32, 0xffffe9a8, 1.6f, 1);
                    }
                } else if (npcWalk(npc.home, dt)) {
                    npc.face = 1;
                    next("eat");
                }
                return;
            }
            case "eat": {
                food[0] = Math.max(0, 1 - q.t / 3.2f);
                food[1] = Math.max(0, 1 - q.t / 4f);
                int bite = (int) Math.floor(q.t / 0.45f);
                if (bite != q.bite) {
                    q.bite = bite;
                    h.chew = 0.2f;
                    burst(h.x - 5, 13, 0xffe07a40, 2, 20, 30, 0.3f, 1);
                    if (bite % 3 == 0) addLabel("냠냠", h.x - 4, 30, 0xffffd447, 0.9f, 1);
                }
                if (q.t >= 4.3f) { food = null; powerUp(); next("power"); }
                return;
            }
            case "power":
                if (q.t >= 2.1f) next("exit");
                return;
            case "exit":
                if (walkTo(hallLayout(panel)[3] + 7, 30, dt)) next("outFade");
                return;
            case "outFade":
                fade = Math.min(1, q.t / 0.35f);
                if (q.t >= 0.4f) leaveToField("다시 사냥터로!");
                return;
            default:
        }
    }

    private void powerUp() {
        hero.sit = false;
        bandage = false;
        setState("cheer");
        hero.vy = 150;
        hero.hp = maxHp;
        burst(hero.x, 18, Color.WHITE, 10, 60, 90, 0.8f, 1);
        sparkle(hero.x, 6, 0xffffd447, 20);
        sparkle(hero.x, 6, 0xff7fe3ff, 10);
        addLabel("튼튼해졌다!", hero.x, 38, 0xffffd447, 2.2f, 1.3f);
        addText("HP MAX", hero.x, 30, 0xff6fdc8c, 1, 10, 1.6f, 0.3f);
        flash = 0.35f;
        flashColor = 0xfffff3b0;
        hero.buff = 6;
    }

    private void leaveToField(String text) {
        float from = panel != null ? panel.x0 + 10 : hero.x;
        scene = "field";
        room = null;
        npc = null;
        food = null;
        panel = null;
        place = null;
        allies.clear();
        hero.sit = false;
        hero.hidden = false;
        hero.x = clamp(from, 8, W - 8);
        hero.y = 0;
        setState("idle");
        int dir = hero.x < W / 2f ? 1 : -1;
        hero.face = dir;
        seq = new Seq();
        seq.kind = "dash";
        seq.dir = dir;
        seq.until = clamp(hero.x + dir * Math.min(W * 0.35f, 150), 12, W - 12);
        if (text != null) addLabel(text, hero.x + dir * 20, 30, 0xff7fe3ff, 1.8f, 1);
    }

    private void stepDash(float dt) {
        fade = Math.max(0, 1 - seq.t / 0.4f);
        hero.run = true;
        boolean done = walkTo(seq.until, RUN_SPEED, dt) || seq.t > 3;
        int puff = (int) Math.floor(seq.t / 0.06f);
        if (puff != seq.puff) { seq.puff = puff; dustCloud(hero.x, seq.dir); }
        if (done) {
            hero.run = false;
            seq = null;
            fade = 0;
            fadeCx = null;
            spawnT = Math.min(spawnT, 1.5f);
            setState("idle");
        }
    }

    /* ── 던전 · 레이드 · 필드 보스 ─────────────────────────────── */

    /** 앱이 알려 준 지금 활동 (없으면 null). 같은 활동이면 무시 */
    synchronized void setActivity(JSONObject a) {
        Place p = a == null ? null : parsePlace(a);
        String key = p == null ? null : p.key;
        if (key == null ? actKey == null : key.equals(actKey)) {
            if (p != null && place != null && key.equals(place.key)) place.endsAt = p.endsAt;
            return;
        }
        Place prev = place;
        actKey = key;
        if (p != null) {
            pendingReturn = null;
            startTravel(p);
        } else if (prev != null || "travel".equals(scene) || "dungeon".equals(scene)) {
            pendingReturn = prev != null ? prev : new Place();
            pendingReturnAt = last + 450;
        }
    }

    private static int argb(JSONObject o, String k, int def) {
        String s = o == null ? null : o.optString(k, null);
        if (s == null || s.isEmpty()) return def;
        try { return Color.parseColor(s); } catch (IllegalArgumentException e) { return def; }
    }

    static Place parsePlace(JSONObject a) {
        Place p = new Place();
        p.kind = a.optString("kind", "day");
        p.key = a.optString("key", p.kind);
        p.name = a.optString("name", "던전");
        p.gate = a.optString("gate", "cave");
        JSONObject th = a.optJSONObject("theme");
        JSONArray sky = th == null ? null : th.optJSONArray("sky");
        p.skyTop = sky != null ? parse(sky.optString(0), 0xff1b1433) : 0xff1b1433;
        p.skyBottom = sky != null ? parse(sky.optString(1), 0xff3d2a5c) : 0xff3d2a5c;
        p.ground = argb(th, "ground", 0xff4a3b6b);
        p.accent = argb(th, "accent", 0xffffd447);
        p.monster = a.optString("monster", "green");
        JSONArray gems = a.optJSONArray("gems");
        if (gems != null && gems.length() > 0) {
            p.gems = new String[gems.length()];
            for (int i = 0; i < gems.length(); i++) p.gems[i] = gems.optString(i);
        }
        JSONArray dr = a.optJSONArray("drops");
        if (dr != null) {
            p.dropAt = new long[dr.length()];
            p.dropGem = new String[dr.length()];
            for (int i = 0; i < dr.length(); i++) {
                JSONArray x = dr.optJSONArray(i);
                p.dropAt[i] = x == null ? 0 : x.optLong(0);
                p.dropGem[i] = x == null ? "ruby" : x.optString(1, "ruby");
            }
        }
        p.arriveAt = a.optLong("arriveAt", wall());
        p.startAt = a.optLong("startAt", p.arriveAt);
        p.endsAt = a.optLong("endsAt", 0);
        p.T = (float) a.optDouble("T", 60);
        p.fromSec = (float) a.optDouble("fromSec", 0);
        JSONObject boss = a.optJSONObject("boss");
        p.boss = boss != null;
        if (boss != null) {
            p.bossName = boss.optString("name", "보스");
            p.bossColor = boss.optString("color", "gold");
            p.crown = boss.optBoolean("crown", false);
            p.horns = boss.optBoolean("horns", false);
            JSONArray sk = boss.optJSONArray("skills");
            if (sk != null) {
                p.skills = new Skill[sk.length()];
                for (int i = 0; i < sk.length(); i++) p.skills[i] = parseSkill(sk.optJSONObject(i));
            }
            p.hp = (float) a.optDouble("hp", 1000);
            p.left = p.hp;
            JSONArray per = a.optJSONArray("perSec");
            if (per != null) {
                p.perSec = new float[per.length()];
                for (int i = 0; i < per.length(); i++) p.perSec[i] = (float) per.optDouble(i);
            }
            JSONArray top = a.optJSONArray("top2");
            if (top != null) {
                p.top2 = new float[top.length()][];
                for (int i = 0; i < top.length(); i++) {
                    JSONArray row = top.optJSONArray(i);
                    p.top2[i] = row == null ? new float[0] : new float[]{(float) row.optDouble(0), (float) row.optDouble(1)};
                }
            }
            JSONArray tm = a.optJSONArray("topMine");
            if (tm != null) {
                p.topMine = new int[tm.length()];
                for (int i = 0; i < tm.length(); i++) p.topMine[i] = tm.optInt(i, -1);
            }
            JSONArray al = a.optJSONArray("allies");
            if (al != null) for (int i = 0; i < al.length() && i < 3; i++) p.allies.add(al.optJSONObject(i));
        }
        return p;
    }

    private static int parse(String s, int def) {
        try { return Color.parseColor(s); } catch (Exception e) { return def; }
    }

    static Skill parseSkill(JSONObject o) {
        Skill k = new Skill();
        if (o == null) return k;
        k.name = o.optString("name", "");
        k.fx = o.optString("fx", "orb");
        k.shape = o.optString("shape", "");
        String c = o.optString("color", "#ffffff");
        k.rainbow = "rainbow".equals(c);
        k.color = k.rainbow ? RAINBOW[0] : parse(c, Color.WHITE);
        k.n = Math.max(1, o.optInt("n", 1));
        k.big = o.optBoolean("big", false);
        return k;
    }

    /** 전투 sec 초(0부터)에 보스가 하는 일: -1 없음 · 0 공격 · 1 첫째 스킬 · 2 둘째 스킬 (boss-moves.js 의 bossMoveAt) */
    static int moveAt(int sec) {
        if (sec < MOVE_FIRST) return -1;
        int k = sec - SKILL_FIRST;
        if (k >= 0 && k % SKILL_EVERY == 0) return 1 + (k / SKILL_EVERY) % 2;
        if ((sec - MOVE_FIRST) % MOVE_EVERY == 0) return 0;
        return -1;
    }

    /** 던전 · 레이드 · 필드 보스 무대는 오른쪽 끝에 붙는다 (battle.js 와 같은 너비 규칙) */
    static float dockW() {
        return W <= 260 ? W - 4 : clamp(Math.round(W * 0.36f), 170, 220);
    }

    static Panel dockRect(float h) {
        return panelRect(W, dockW(), h);
    }

    /** 무대 왼쪽에서 보스 앞까지 달려가는 시간(초): 이만큼 먼저 들어가면 0초(첫 공격)에 딱 도착한다 */
    static float approachSec() {
        return Math.max(0.6f, (dockW() - 68) / RUN_SPEED + 0.4f);
    }

    private void setFade(Panel r) {
        fadeCx = r.x0 + r.w / 2;
    }

    private void startTravel(Place p) {
        if (seq != null && "inn".equals(seq.kind)) { hero.hp = maxHp; bandage = false; }
        if ("faint".equals(hero.state) || "sleep".equals(hero.state)) setState("idle");
        hero.sit = false;
        hero.hidden = false;
        place = p;
        room = null;
        npc = null;
        food = null;
        clearField();
        // 보스전: 내 첫 공격 시각(앱 던전 탭의 '이동 n초'가 끝나는 때)에 맞춰 보스 앞에 도착하도록 먼저 무대에 들어간다
        p.hitAt = p.boss ? p.startAt + (long) (p.fromSec * 1000) : p.arriveAt;
        p.enterAt = p.boss ? p.hitAt - (long) (approachSec() * 1000) : p.arriveAt;
        float left = (p.enterAt - wall()) / 1000f;
        if (left <= 0.4f) { enterDungeon(true); return; }
        scene = "travel";
        Panel from = panelRect(hero.x, Math.min(180, dockW()), 48);
        Panel to = dockRect(48);
        panel = panelRect(hero.x, Math.min(180, dockW()), 48);
        setFade(panel);
        float off = Math.round(Math.min(48, from.w * 0.28f));
        hero.x = from.x0 + off;
        hero.y = 0;
        hero.face = 1;
        setState("idle");
        seq = new Seq();
        seq.kind = "travel";
        seq.dur = left;
        seq.from = from;
        seq.to = to;
        seq.off = off;
        seq.signX = off + 40 + left * ROAD_SPEED * 0.3f;
        seq.gateX = off + 12 + left * ROAD_SPEED;
        say(p.name + josaRo(p.name) + " 출발!", 2.4f);
    }

    private void stepTravel(float dt) {
        if (seq.from != null && seq.to != null && panel != null) {
            float u = clamp(seq.t / Math.max(0.3f, Math.min(1.2f, seq.dur * 0.6f)), 0, 1);
            u = u * u * (3 - 2 * u);
            panel.x0 = Math.round(seq.from.x0 + (seq.to.x0 - seq.from.x0) * u);
            panel.w = Math.round(seq.from.w + (seq.to.w - seq.from.w) * u);
            panel.h = seq.to.h;
            setFade(panel);
            hero.x = panel.x0 + seq.off;
        }
        seq.scroll += ROAD_SPEED * dt;
        hero.run = true;
        hero.walking = true;
        hero.face = 1;
        int puff = (int) Math.floor(seq.t / 0.08f);
        if (puff != seq.puff) { seq.puff = puff; dustCloud(hero.x, 1); }
        if (seq.t >= seq.dur - 0.35f) fade = Math.min(1, (seq.t - (seq.dur - 0.35f)) / 0.35f);
        if (seq.t >= seq.dur) { hero.run = false; enterDungeon(false); }
    }

    /** 던전 · 보스 무대 시작 (오른쪽 끝) */
    private void enterDungeon(boolean skipFade) {
        Place p = place;
        scene = "dungeon";
        panel = dockRect(50);
        setFade(panel);
        hero.y = 0;
        hero.face = 1;
        hero.run = false;
        setState("idle");
        if (skipFade) { seq = null; fade = 0; } else { seq = new Seq(); seq.kind = "arrive"; }
        allies.clear();
        if (p.boss) {
            p.bossX = panel.x1() - 24;
            p.spot = p.bossX - 30;
            p.lastSec = -1;
            p.moveSec = -1;
            p.move = null;
            p.left = p.hp;
            p.dead = false;
            // 이미 싸우는 중(늦게 들어옴)이면 보스 앞에서, 아니면 무대 왼쪽에서 달려간다
            boolean late = (wall() - p.startAt) / 1000f >= p.fromSec - 0.3f;
            hero.x = late ? p.spot : panel.x0 + 14;
            for (int i = 0; i < p.allies.size(); i++) {
                Ally a = new Ally();
                a.gear = p.allies.get(i);
                a.tx = p.spot - 14 - i * 12;
                a.x = late ? a.tx : panel.x0 + 8;
                a.delay = late ? 0 : 0.15f + i * 0.2f;
                a.phase = rand(0, 2);
                a.atkT = rand(0, 1);
                allies.add(a);
            }
        } else {
            hero.x = panel.x0 + 24;
            spawnT = 0.5f;
            // 지난 보석은 건너뛴다 (다시 열었을 때 한꺼번에 튀지 않게)
            p.dropIdx = 0;
            long now = wall();
            while (p.dropIdx < p.dropAt.length && p.dropAt[p.dropIdx] <= now - 2000) p.dropIdx++;
        }
        addLabel(p.boss ? p.name + " 도착! " + p.bossName : p.name + " 도착!", panel.x0 + panel.w / 2, 40, 0xffffe9a8, 2.2f, 1);
    }

    private float cum(Place p, float t) {
        int k = Math.max(0, Math.min((int) p.T, (int) Math.floor(t)));
        float sum = 0;
        for (int i = 0; i < k && i < p.perSec.length; i++) sum += p.perSec[i];
        if (k < p.perSec.length) sum += p.perSec[k] * Math.max(0, Math.min(1, t - k));
        return sum;
    }

    /** 보스전: 0초(내 첫 공격)에 맞춰 보스 앞에 도착 → 용사 · 파티원이 번갈아 때리고, 보스는 공격 · 고유 스킬로 맞선다 */
    private void bossStep(float dt) {
        Place p = place;
        float t = (wall() - p.startAt) / 1000f;
        float tt = clamp(t, 0, p.T);
        float from = p.fromSec;
        p.left = Math.max(0, p.hp - cum(p, tt) - p.extra);
        p.hurt = Math.max(0, p.hurt - dt);
        float bx = p.bossX;
        if (!p.dead && p.left <= 0) {
            p.dead = true;
            p.deadT = 0;
            p.move = null;
            burst(bx, 18, 0xffffd447, 26, 110, 140, 0.9f, 2);
            burst(bx, 18, Color.WHITE, 14, 80, 120, 0.7f, 1);
            shake = Math.max(shake, 6);
            addText("BOSS DOWN!", bx, 40, 0xffffd447, 2, 22, 2f, 0);
        }
        if (p.dead) p.deadT += dt;
        int sec = (int) Math.floor(tt);
        if (sec != p.lastSec && t >= 0 && t < p.T && !p.dead) {
            p.lastSec = sec;
            if (sec < p.top2.length) {
                float[] row = p.top2[sec];
                int mine = sec < p.topMine.length ? p.topMine[sec] : 0;
                for (int k = 0; k < row.length; k++) {
                    if (row[k] <= 0) continue;
                    addText(String.format(Locale.ROOT, "%,d", Math.round(row[k])), bx + rand(-8, 8), 34 + k * 7, k == mine ? Color.WHITE : 0xffc9c3dd, 1, 22, 0.9f, k * 0.15f);
                }
            }
        }
        bossMoves(p, t);
        Hero h = hero;
        if ("attack".equals(h.state)) {
            if (!h.hitDone && h.t >= 0.12f) {
                h.hitDone = true;
                if (!p.dead) { p.hurt = 0.12f; burst(bx - 12, 14, Color.WHITE, 4, 40, 50, 0.3f, 1); }
            }
            if (h.t >= 0.36f) setState("idle");
        } else if ("cheer".equals(h.state)) {
            if (h.t >= 0.7f && h.y == 0) setState("idle");
        } else if (!p.dead && t < from) {
            // 0초에 맞춰 보스 앞으로 달려간다
            float d = Math.abs(p.spot - h.x);
            h.run = d > 1;
            if (walkTo(p.spot, Math.max(RUN_SPEED, d / Math.max(0.15f, from - t - 0.2f)), dt)) { h.run = false; h.face = 1; }
        } else if (!p.dead) {
            h.run = false;
            if (walkTo(p.spot, HERO_SPEED, dt)) {
                h.face = 1;
                h.atkCd = Math.max(0, h.atkCd - dt);
                if (h.atkCd <= 0) { setState("attack"); h.hitDone = false; h.atkCd = 0.8f; }
            }
        } else if (p.dead && "idle".equals(h.state) && h.y == 0 && rnd.nextFloat() < dt) {
            setState("cheer");
            h.vy = 100;
        }
        // 파티원: 뒤따라 들어와 자리를 잡고 함께 때린다
        for (Ally a : allies) {
            a.hit = Math.max(0, a.hit - dt);
            a.swing = Math.max(0, a.swing - dt);
            if (a.delay > 0) { a.delay -= dt; continue; }
            float d = a.tx - a.x;
            if (Math.abs(d) > 1) {
                a.walk = true;
                a.x += Math.signum(d) * Math.min(Math.abs(d), Math.max(RUN_SPEED, Math.abs(d) / Math.max(0.15f, from - t - 0.2f)) * dt);
                continue;
            }
            a.x = a.tx;
            a.walk = false;
            a.atkT += dt;
            if (!p.dead && t >= from && a.atkT > 0.9f + (a.phase % 0.6f)) { a.atkT = 0; a.swing = 0.36f; }
        }
    }

    /** 보스 공격 · 고유 스킬: 전투 시간표(moveAt)대로, 용사가 보스 앞에 온 뒤부터 */
    private void bossMoves(Place p, float t) {
        if (p.dead || t < p.fromSec || t >= p.T) {
            if (p.dead) p.move = null;
            return;
        }
        int sec = (int) Math.floor(t);
        if (sec != p.moveSec) {
            p.moveSec = sec;
            int m = moveAt(sec);
            // 그 초에 막 들어선 때만 시작 (늦게 열었으면 다음 동작부터)
            if (m >= 0 && t - sec < 0.4f) startMove(p, m, sec);
        }
        Move m = p.move;
        if (m == null) return;
        float mt = t - m.sec;
        if (m.def != null && ("slam".equals(m.def.fx) || "dash".equals(m.def.fx)) && !m.landed && mt >= 1.0f) {
            m.landed = true;
            float x = p.bossX + bossPose(p, t, new Pose()).dx;
            shake = Math.max(shake, 5);
            for (int k = 0; k < 3; k++) { dustCloud(x - 6, 1); dustCloud(x + 6, -1); }
        }
        if (!m.hitDone && mt >= (m.skill ? SKILL_HIT : ATK_HIT)) {
            m.hitDone = true;
            partyHit(m, m.skill ? SKILL_PCT : ATK_PCT);
        }
        if (mt >= (m.skill ? SKILL_DUR : ATK_DUR)) p.move = null;
    }

    private void startMove(Place p, int m, int sec) {
        Skill def = null;
        if (m > 0) {
            if (p.skills.length < m) return;
            def = p.skills[m - 1];
        }
        Move mv = new Move();
        mv.skill = m > 0;
        mv.idx = Math.max(0, m - 1);
        mv.sec = sec;
        mv.def = def;
        p.move = mv;
        if (def != null) addLabel("「" + def.name + "」", p.bossX - 6, 46, def.rainbow ? Color.WHITE : def.color, 1.8f, 1);
    }

    /** 보스 공격이 닿는다: 용사 체력이 조금 깎이고(최대의 30% 아래로는 막아 냄) 파티원도 번쩍 */
    private void partyHit(Move m, float pct) {
        Hero h = hero;
        int color = m.def != null ? fxColor(m.def, 0) : Color.WHITE;
        shake = Math.max(shake, m.skill ? 4 : 2);
        burst(h.x, 10, color, m.skill ? 8 : 4, 50, 60, 0.4f, 1);
        int dmg = Math.max(1, Math.round(maxHp * pct));
        if (h.hp - dmg < maxHp * HP_FLOOR) {
            addText("GUARD", h.x, h.y + 28, 0xff9fd8ff, 1, 22, 0.8f, 0);
        } else {
            h.hp -= dmg;
            h.lastHit = time;
            addText("-" + dmg, h.x, h.y + 28, 0xffff6d6d, 1, 22, 0.9f, 0);
        }
        h.hitFlash = 0.12f;
        if (!"attack".equals(h.state)) h.x -= 2;
        for (Ally a : allies) {
            a.hit = 0.15f;
            if (m.skill) burst(a.x, 10, color, 4, 40, 50, 0.35f, 1);
        }
    }

    int fxColor(Skill def, int i) {
        return def.rainbow ? RAINBOW[Math.floorMod(i + (int) Math.floor(time * 12), RAINBOW.length)] : def.color;
    }

    /** 보스 그림의 위치 · 모양: 공격은 움츠렸다 앞으로 들이받고, 스킬은 기를 모은다 (내려찍기 · 돌진은 몸이 움직인다) */
    Pose bossPose(Place p, float t, Pose out) {
        out.dx = 0;
        out.dy = 0;
        out.frame = p.hurt > 0 ? "hurt" : ((int) Math.floor(time * 2)) % 2 == 1 ? "squash" : "idle";
        Move m = p.move;
        if (m == null) return out;
        float mt = t - m.sec;
        if (!m.skill) {
            if (mt < 0.25f) { out.dx = 2; out.frame = "squash"; }
            else if (mt < 0.45f) { out.dx = Math.round(-14 * ((mt - 0.25f) / 0.2f)); out.frame = "stretch"; }
            else { out.dx = Math.round(-14 * Math.max(0, 1 - (mt - 0.45f) / 0.35f)); out.frame = "idle"; }
            return out;
        }
        String fx = m.def.fx;
        if ("slam".equals(fx)) {
            if (mt < 0.5f) out.frame = "squash";
            else if (mt < 1.0f) {
                float u = (mt - 0.5f) / 0.5f;
                out.dx = -Math.round(u * 10);
                out.dy = Math.round((float) Math.sin(u * Math.PI) * 24);
                out.frame = "stretch";
            } else if (mt < 1.2f) { out.dx = -10; out.frame = "squash"; }
            else { out.dx = -Math.round(10 * Math.max(0, 1 - (mt - 1.2f) / 0.6f)); out.frame = "idle"; }
            return out;
        }
        if ("dash".equals(fx)) {
            float reach = Math.max(0, p.bossX - (hero.x + 18));
            if (mt < 0.7f) out.frame = "squash";
            else if (mt < 0.95f) { out.dx = -Math.round(reach * ((mt - 0.7f) / 0.25f)); out.frame = "stretch"; }
            else if (mt < 1.15f) { out.dx = -Math.round(reach); out.frame = "squash"; }
            else { out.dx = -Math.round(reach * Math.max(0, 1 - (mt - 1.15f) / 0.55f)); out.frame = "idle"; }
            return out;
        }
        if (mt < SKILL_CAST) out.frame = ((int) Math.floor(mt * 10)) % 2 == 1 ? "squash" : "idle";
        return out;
    }

    static int gemColor(String key) {
        switch (key == null ? "" : key) {
            case "ruby": return 0xffff4d6d;
            case "amber": return 0xffff9f43;
            case "topaz": return 0xffffd447;
            case "emerald": return 0xff4cd98a;
            case "sapphire": return 0xff4aa8ff;
            case "amethyst": return 0xffb46cff;
            default: return Color.WHITE;
        }
    }

    /** 요일 던전: 정해진 때(정산과 같은 계산)마다 용사 머리 위로 보석이 튀어 오른다 */
    private void dropStep() {
        Place p = place;
        if (!"dungeon".equals(scene) || p == null || p.boss || p.dropAt.length == 0) return;
        long now = wall();
        while (p.dropIdx < p.dropAt.length && p.dropAt[p.dropIdx] <= now) {
            int i = p.dropIdx++;
            if (now - p.dropAt[i] > 3000) continue;
            int col = gemColor(p.dropGem[i]);
            GemFx g = new GemFx();
            g.key = p.dropGem[i];
            g.x = hero.x;
            g.y = hero.y + 18;
            g.vy = 60;
            gemFx.add(g);
            sparkle(hero.x, 14, col, 10);
            addText("+1", hero.x + 9, hero.y + 30, col, 1, 22, 1.2f, 0);
        }
    }

    private void activityLogic() {
        long now = wall();
        // 앱을 열지 않아도 시간이 다 된 활동은 끝낸다
        if (place != null && actKey != null) {
            boolean over = place.boss ? now > place.startAt + (long) (place.T * 1000) + 15000 : place.endsAt > 0 && now > place.endsAt;
            if (over) {
                Place prev = place;
                actKey = null;
                pendingReturn = prev;
                pendingReturnAt = last;
            }
        }
        if (pendingReturn != null && last >= pendingReturnAt) {
            Place prev = pendingReturn;
            pendingReturn = null;
            startReturn(prev);
        }
    }

    private void startReturn(Place prev) {
        if (!"dungeon".equals(scene) && !"travel".equals(scene)) { place = null; return; }
        JSONObject res = lastResult != null && prev.kind != null && prev.kind.equals(lastResult.optString("kind"))
                && wall() - lastResultAt < 8000 ? lastResult : null;
        String text = "돌아가자!";
        boolean win = false;
        if ("raid".equals(prev.kind)) {
            win = res != null && res.optBoolean("win");
            text = res == null ? "레이드 끝!" : win ? "토벌 성공!" : res.optBoolean("giveUp") ? "후퇴…" : "토벌 실패…";
        } else if ("fieldBoss".equals(prev.kind)) {
            win = res != null && res.optBoolean("killed");
            text = res != null ? "딜 " + res.optInt("rank") + "위!" : "필드 보스 끝!";
        } else if ("day".equals(prev.kind)) {
            text = res != null && res.optInt("count") > 0 ? "보석 " + res.optInt("count") + "개 획득!" : "사냥 끝!";
        }
        Place p = place;
        if (win && p != null && p.boss && !p.dead) { p.left = 0; p.dead = true; p.deadT = 0; burst(p.bossX, 18, 0xffffd447, 26, 110, 140, 0.9f, 2); }
        slimes.clear();
        setState(win || "day".equals(prev.kind) ? "cheer" : "idle");
        if ("cheer".equals(hero.state)) hero.vy = 130;
        addLabel(text, hero.x, 38, win ? 0xffffd447 : 0xffffe9a8, 2.2f, 1.2f);
        seq = new Seq();
        seq.kind = "return";
        seq.phase = "result";
    }

    private void stepReturn(float dt) {
        if ("result".equals(seq.phase)) {
            if ("cheer".equals(hero.state) && hero.t >= 0.7f && hero.y == 0) setState("idle");
            if (seq.t >= 2f) {
                scene = "travel";
                place = null;
                allies.clear();
                panel = dockRect(48);
                setFade(panel);
                hero.x = panel.x1() - Math.round(Math.min(48, panel.w * 0.28f));
                hero.face = -1;
                seq.scroll = 0;
                next("road");
            }
            return;
        }
        seq.scroll -= ROAD_SPEED * dt;
        hero.run = true;
        hero.walking = true;
        hero.face = -1;
        int puff = (int) Math.floor(seq.t / 0.08f);
        if (puff != seq.puff) { seq.puff = puff; dustCloud(hero.x, -1); }
        if (seq.t >= 2.2f) fade = Math.min(1, (seq.t - 2.2f) / 0.35f);
        if (seq.t >= 2.6f) { hero.run = false; leaveToField("사냥터 도착!"); }
    }

    /* ── 앱에서 오는 일 ─────────────────────────────── */

    synchronized void setup(JSONObject o) {
        if (o == null) return;
        maxHp = Math.max(1, o.optInt("maxHp", maxHp));
        atk = Math.max(1, o.optInt("atk", atk));
        def = Math.max(0, o.optInt("def", def));
        level = Math.max(1, o.optInt("level", level));
        crit = (float) o.optDouble("crit", crit);
        critMult = (float) o.optDouble("critMult", critMult);
        name = o.optString("name", name);
        chatter = o.optString("chatter", chatter);
        // 앱이 아직 받아 가지 않은 동전(rCoins)은 앱의 남은 수에 안 들어 있다
        if (o.has("coinsLeft")) coinsLeft = Math.max(0, o.optInt("coinsLeft", coinsLeft) - rCoins);
        JSONObject g = o.optJSONObject("gear");
        if (g != null) gear = g;
        JSONObject sp = o.optJSONObject("spawn");
        if (sp != null) {
            spawnMin = (float) sp.optDouble("min", spawnMin);
            spawnMax = (float) sp.optDouble("max", spawnMax);
            spawnMaxAlive = sp.optInt("alive", spawnMaxAlive);
        }
        hero.hp = Math.min(hero.hp, maxHp);
    }

    private void loadSetup() {
        SharedPreferences p = Store.prefs(ctx);
        try {
            String s = p.getString(PREF_SETUP, null);
            if (s != null) {
                setup(new JSONObject(s));
                return;
            }
            // 예전 버전에서 올라온 경우: 위젯 요약으로 용사 모습 · 체력만이라도
            JSONObject snap = Store.snapshot(ctx);
            if (snap == null) return;
            JSONObject o = new JSONObject();
            JSONObject h = snap.optJSONObject("hero");
            if (h != null) {
                o.put("maxHp", h.optInt("maxHp", maxHp));
                o.put("level", h.optInt("level", level));
                o.put("name", h.optString("name", name));
            }
            JSONObject g = snap.optJSONObject("gear");
            if (g != null) o.put("gear", g);
            setup(o);
        } catch (Exception ignored) { }
    }

    /** 위젯 아래 한 줄: 지금 용사가 어디서 무엇을 하는지 */
    synchronized String describe() {
        int pct = Math.round(100f * Math.max(0, hero.hp) / Math.max(1, maxHp));
        if ("faint".equals(hero.state)) return "쓰러졌다! 여관으로 옮겨지는 중…";
        if ("inn".equals(scene) || (seq != null && "inn".equals(seq.kind))) {
            if (food != null) return "여관 식당에서 밥 먹는 중";
            return "여관에서 회복 중 · HP " + pct + "%";
        }
        if ("travel".equals(scene)) {
            if (place != null) return place.name + josaRo(place.name) + " 가는 중";
            return "사냥터로 돌아가는 중";
        }
        if ("dungeon".equals(scene) && place != null) {
            if (place.boss) {
                int left = Math.round(100f * Math.max(0, place.left) / Math.max(1, place.hp));
                return place.dead ? place.bossName + " 토벌!" : place.bossName + " 전투 중 · 보스 " + left + "%";
            }
            return place.name + "에서 보석 사냥 중";
        }
        return "사냥터에서 슬라임 사냥 중";
    }

    private void loadActivity() {
        try {
            String s = Store.prefs(ctx).getString(PREF_ACTIVITY, null);
            if (s != null && !s.isEmpty() && !"null".equals(s)) setActivity(new JSONObject(s));
        } catch (Exception ignored) { }
    }

    /** 앱에서 생긴 일: 보상(상자·경험치), 레벨 업, 물약, 결과, 보스 추가 피해 */
    synchronized void event(JSONObject ev) {
        String type = ev.optString("type");
        Hero h = hero;
        switch (type) {
            case "reward": {
                float lift = 0;
                int xp = ev.optInt("xp");
                int gold = ev.optInt("gold");
                if (xp > 0) { addText("+" + xp + " EXP", h.x, h.y + 26 + lift, 0xff7fe3ff, 1, 22, 1.5f, 0); lift += 8; }
                if (gold > 0) addText("+" + gold + "G", h.x, h.y + 26 + lift, 0xffffd447, 1, 22, 1.5f, 0);
                double heal = ev.optDouble("heal", 0);
                if (heal > 0 && !"faint".equals(h.state) && !"inn".equals(scene)) {
                    int amt = (int) Math.round(maxHp * Math.min(1, heal));
                    int real = Math.min(amt, maxHp - Math.round(h.hp));
                    h.hp = Math.min(maxHp, h.hp + amt);
                    if (real > 0) addText("+" + real, h.x + 8, h.y + 18, 0xff6fdc8c, 1, 22, 1.1f, 0.3f);
                }
                JSONObject item = ev.optJSONObject("item");
                if (item != null && "field".equals(scene)) spawnChest(item);
                if ((xp > 0 || item != null) && ("idle".equals(h.state) || "cheer".equals(h.state)) && seq == null) { setState("cheer"); h.vy = 100; }
                break;
            }
            case "levelUp":
                h.hp = maxHp;
                addText("LEVEL UP!", h.x, h.y + 34, 0xff7fe3ff, 2, 10, 2.2f, 0);
                sparkle(h.x, 4, 0xff7fe3ff, 22);
                sparkle(h.x, 4, 0xffffd447, 10);
                break;
            case "potion":
                if ("faint".equals(h.state)) { h.hp = maxHp; setState("cheer"); h.vy = 120; }
                h.hp = maxHp;
                addText("FULL", h.x, h.y + 24, 0xff6fdc8c, 1, 22, 1.2f, 0);
                sparkle(h.x, 2, 0xffff8fa3, 12);
                break;
            case "result":
                lastResult = ev;
                lastResultAt = wall();
                break;
            case "bossExtra":
                if (place != null && place.key != null && place.key.equals(ev.optString("key"))) {
                    float before = place.extra;
                    place.extra = (float) ev.optDouble("extra", place.extra);
                    if (place.extra > before && place.boss && "dungeon".equals(scene)) {
                        place.hurt = 0.12f;
                        addText(String.valueOf(Math.round(place.extra - before)), place.bossX + rand(-6, 6), 30, 0xffffd447, 1, 22, 0.8f, 0);
                    }
                }
                break;
            case "equip":
                sparkle(h.x, 4, rarityColor(ev.optString("rarity", "common")), 10);
                break;
            case "say": {
                String text = ev.optString("text", "");
                if (!text.isEmpty()) say(text, (float) ev.optDouble("life", 4));
                if (ev.optBoolean("sparkle")) sparkle(h.x, 4, 0xffffd447, 12);
                if (ev.optBoolean("cheer") && "idle".equals(h.state) && seq == null) { setState("cheer"); h.vy = 120; }
                break;
            }
            case "replaced":
                // 다른 모험(백업 불러오기)으로 바뀜: 사냥터에서 새로 시작
                slimes.clear();
                coins.clear();
                chests.clear();
                seq = null;
                scene = "field";
                room = null;
                panel = null;
                npc = null;
                food = null;
                place = null;
                actKey = null;
                pendingReturn = null;
                bandage = false;
                fade = 0;
                hero.hp = maxHp;
                hero.sit = false;
                hero.hidden = false;
                hero.run = false;
                hero.x = W * 0.5f;
                hero.y = 0;
                setState("idle");
                break;
            default:
        }
    }

    /** 필드를 눌렀을 때 (도트 좌표, y 는 땅에서의 높이). 보스전이면 "boss" 를 돌려준다 */
    synchronized String tap(float x, float y) {
        if ("dungeon".equals(scene) && place != null && place.boss && !place.dead && Math.abs(x - place.bossX) < 22) return "boss";
        for (Slime s : slimes) {
            if (s.dead) continue;
            if (Math.abs(x - s.x) < 8 * s.size && y >= s.y - 1 && y < s.y + 11 * s.size) {
                int dir = (int) Math.signum(s.x - hero.x);
                damageSlime(s, rollHeroDamage(0.6f), dir == 0 ? 1 : dir);
                burst(s.x, s.y + 6, Color.WHITE, 5, 40, 50, 0.3f, 1);
                return "slime";
            }
        }
        if (Math.abs(x - hero.x) < 8 && y >= hero.y - 1 && y < hero.y + 18) {
            if ("field".equals(scene) && seq == null && "idle".equals(hero.state)) { setState("cheer"); hero.vy = 120; }
            if (chatter != null && !chatter.isEmpty() && "field".equals(scene)) say(chatter, 4);
            return "hero";
        }
        return "";
    }

    /** 앱에 넘길 상태와 사냥 기록 (가져가면 기록은 비운다) */
    synchronized JSONObject take() {
        JSONObject out = new JSONObject();
        try {
            JSONObject rep = new JSONObject();
            rep.put("kills", rKills);
            rep.put("kings", rKings);
            rep.put("coins", rCoins);
            rep.put("faints", rFaints);
            rep.put("dgKills", rDgKills);
            out.put("report", rep);
            rKills = 0; rKings = 0; rCoins = 0; rFaints = 0; rDgKills = 0;
            out.put("status", status());
        } catch (Exception ignored) { }
        save();
        return out;
    }

    synchronized JSONObject status() {
        JSONObject st = new JSONObject();
        try {
            st.put("hp", Math.max(0, Math.round(hero.hp)));
            st.put("maxHp", maxHp);
            st.put("fainted", "faint".equals(hero.state));
            st.put("inn", "inn".equals(scene) || (seq != null && "inn".equals(seq.kind)));
            st.put("place", scene);
            st.put("scene", sceneSig());
        } catch (Exception ignored) { }
        return st;
    }

    /* ── 저장 · 복원 ─────────────────────────────── */

    synchronized void save() {
        try {
            JSONObject o = new JSONObject();
            o.put("hp", hero.hp);
            o.put("inn", seq != null && "inn".equals(seq.kind));
            o.put("bandage", bandage);
            o.put("kills", kills);
            o.put("nextKing", nextKing);
            o.put("rKills", rKills);
            o.put("rDgKills", rDgKills);
            o.put("rKings", rKings);
            o.put("rCoins", rCoins);
            o.put("rFaints", rFaints);
            o.put("coinsLeft", coinsLeft);
            o.put("savedAt", wall());
            Store.prefs(ctx).edit().putString(PREF_STATE, o.toString()).apply();
        } catch (Exception ignored) { }
    }

    private void restore() {
        try {
            String s = Store.prefs(ctx).getString(PREF_STATE, null);
            if (s == null) return;
            JSONObject o = new JSONObject(s);
            hero.hp = (float) Math.min(maxHp, o.optDouble("hp", maxHp));
            kills = o.optInt("kills");
            nextKing = o.optInt("nextKing", 20);
            rKills = o.optInt("rKills");
            rDgKills = o.optInt("rDgKills");
            rKings = o.optInt("rKings");
            rCoins = o.optInt("rCoins");
            rFaints = o.optInt("rFaints");
            coinsLeft = o.optInt("coinsLeft", coinsLeft);
            if (o.optBoolean("inn") || hero.hp <= 0) {
                // 여관에서 쉬던 중이었으면 지난 시간만큼 회복한 채 객실에서 이어서
                float away = (wall() - o.optLong("savedAt", wall())) / 1000f;
                hero.hp = Math.max(1, Math.min(maxHp, hero.hp + maxHp * INN_REGEN * away));
                seq = new Seq();
                seq.kind = "inn";
                seq.cx = W / 2f;
                enterInnRoom();
                hero.hp = Math.max(1, Math.min(maxHp, (float) o.optDouble("hp", 1) + maxHp * INN_REGEN * away));
                setState("idle");
                seq.phase = "rest";
                seq.wt = 1;
            }
        } catch (Exception ignored) { }
    }
}
