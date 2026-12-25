package com.calendarpg.app;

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
    static final float ATK_PCT = 0.04f;
    static final float SKILL_PCT = 0.09f;
    /** 보스 공격으로 용사 체력은 최대의 30% 아래로 내려가지 않는다 (막기) */
    static final float HP_FLOOR = 0.3f;
    static final int[] RAINBOW = {0xffff4d6d, 0xffff9f43, 0xffffd447, 0xff6fdc8c, 0xff4aa8ff, 0xffc07bff};
    static final String PREF_STATE = "field_state";
    static final String PREF_SETUP = "field_setup";
    static final String PREF_ACTIVITY = "field_activity";
    static final String PREF_REPORT = "field_report";
    /** 자동 시전 첫 시각 (스킬 순서대로, skills.js 의 AUTO_FIRST) */
    static final float[] AUTO_FIRST = {2, 4, 6, 8};
    // 사냥터 단계 몬스터 · 보스 (battle.js 와 같은 값)
    /** 걷는 몬스터 · 나는 몬스터 (도트/초) · 원거리 몬스터가 쏘기 전 힘 모으기 · 포물선 투사체 중력 */
    static final float WALK_SPEED = 13, FLY_SPEED = 14, AIM_TIME = 0.35f, SHOT_GRAV = 240;
    /** 보스 등장 경고 · 들어와서 첫 스킬까지 · 스킬 뒤 잠깐 멈춤 · 떨어지는 바위/운석 빠르기 */
    /** 손맛 (battle.js 의 같은 이름 값): 잃은 체력을 남겨 두는 시간 · 빠지는 빠르기 · 눌림 · 갈라짐 · 보스 표적 · 격분 · 체력 부족 */
    static final float LAG_HOLD = 0.3f, LAG_DRAIN = 1.2f, HIT_T = 0.3f, DEATH_T = 0.35f, DROP_WARN = 0.9f, RAGE = 0.3f, LOW_HP = 0.25f;
    static final float BOSS_CALL = 2.6f, BOSS_FIRST = 3, BOSS_RECOVER = 0.45f, DROP_SPEED = 220;
    /** 소환으로 늘어나는 몬스터 상한 */
    static final int MOB_CAP = 7;

    /** 원거리 기본 공격 투사체 색 (skills.js 의 PROJ_COLORS) */
    static int projColor(String proj) {
        if ("magic".equals(proj)) return 0xffc9a0ff;
        if ("bullet".equals(proj)) return 0xffffe9a8;
        return 0xffe8dcc8;
    }

    /* ── 상태 ─────────────────────────────── */

    /**
     * 스킬로 움직이는 쪽 (용사 · 파티원): 돌진 · 도약 · 순간이동 중에는 스킬이 정한 자리 · 높이 · 자세 · 방향 · 투명도 (battle.js 의 applyMotion).
     * mvLock = 남은 잠금(초), mvHold = 제자리 동작(자세만), mvFrame = 마지막으로 움직인 프레임
     */
    static class Mover {
        float x, mvLock, mvY, fxAlpha = 1;
        boolean mvHold;
        String fxPose = "idle0";
        int fxFace = 1;
        long mvFrame = -1;
    }

    static final class Hero extends Mover {
        Hero() { x = W * 0.5f; }

        float y, vx, vy, t, anim, invuln, atkCd, hitFlash, chew, buff, lastHit = -99, wanderX = -1, wanderT = 2, hp;
        /** 돌진 · 도약이 막 끝난 참(부딪혀도 안 다침) · 과열 화염탄(불붙은 탄) 남은 시간 */
        float graceT, fireT;
        /** 막대에 남겨 둔 잃은 체력 · 남겨 두는 시간 */
        float lagHp, lagT;
        /** 원거리: 너무 붙으면 잠깐 물러서기 · 스킬 시전 빛 · 공격 동작 길이(공격 속도) · 회복 숫자 모으기 */
        float kite, castT, atkDur = 0.36f, healAcc, healShown = -99;
        int face = -1, castColor = Color.WHITE;
        String state = "idle";
        boolean walking, run, sit, hidden, hitDone;
        Chest chest;
        /** 자동 시전 스킬마다 남은 재사용 대기(초) */
        float[] autoT = new float[0];
        /** 원거리 공격 목표 */
        Slime shotTarget;
    }

    static final class Slime {
        float x, y, vx, vy, t, hopT, squash, stretch, flash, lastHurt = -99, deadT, hp, maxHp, atk, def;
        /** 밀쳐진 직후 잠깐 멈춤 (원거리 공격은 밀쳐내지 못해 계속 다가온다) */
        float stagger;
        /** 손맛: 막대에 남겨 둔 잃은 체력 · 눌림 · 맞은 쪽 · 떨어지는 중 · 격분 · 다음 김 */
        float lagHp, lagT, hitT, steamT;
        int hitDir;
        boolean drop, rage;
        int face, size = 1;
        String color, kind = "normal";
        boolean onGround = true, entered, dead;
        /** 체형(그림 묶음) · 움직임(hop 통통 · walk 걷기 · fly 날기) · 역할(melee · ranged · boss) · 이름 · 투사체 (battle.js 의 newMob) */
        String arch = "slime", move = "hop", role = "melee", name = "", proj = "";
        /** 빠르기 배수 · 원거리 사거리 · 쏘는 간격 · 다음 발까지 · 힘 모으기 · 나는 높이 · 흔들림 위상 · 보스 다음 스킬까지 */
        float speed = 1, range, shotCd, shotT, aimT, alt, phase, skillT;
        /** 체형 높이(입 · 손 위치) · 투사체 색 · 대표 색 · 밝은 색 (0 이면 슬라임 색) */
        int archH = 12, projColor = Color.WHITE, main, light;
        boolean walking, crown, horns, summoned;
        /** 쓰는 스킬 · 순서대로 쓸 스킬들 · 다음 순서 · 오라 빛깔 (battle.js 의 skill · skills · skillN · tint) */
        BossSkill skill;
        BossSkill[] skills = new BossSkill[0];
        int skillN, tint = 0xffff4d6d;
        BossCast cast;
        /** 스킬이 알아보는 번호 · 상태 이상 (battle.js 의 uid · freshStatus) */
        int uid;
        final SkillFx.Status st = new SkillFx.Status();
    }

    /** 원거리 몬스터 투사체 모양 (field-stages.js 의 MONSTER_PROJ) */
    static final class ProjDef {
        String motion = "line";
        int size = 1;
        float glow, speed = 80;
        boolean trail;

        static ProjDef parse(JSONObject o) {
            ProjDef d = new ProjDef();
            if (o == null) return d;
            d.motion = o.optString("motion", d.motion);
            d.size = o.optInt("size", d.size);
            d.glow = (float) o.optDouble("glow", 0);
            d.speed = (float) o.optDouble("speed", d.speed);
            d.trail = o.optBoolean("trail");
            return d;
        }
    }

    /** 단계 보스의 스킬 (field-stages.js 의 boss.skills) */
    static final class BossSkill {
        String kind = "nova", name = "", obj = "";
        /** 소환할 몬스터 · 소환 빛 [종류, 생김새] · 뛰어오르기 · 연속 공격 */
        String[] monsters = new String[0], fx = {"ring", ""};
        boolean hop;
        BossHit[] hits = new BossHit[0];
        int color = Color.WHITE, count = 1;
        float cd = 8, tele = 1, mult = 1, radius = 10, spread, dur = 1, tick = 0.5f, speed = 40, width = 10, step = 10, interval = 0.1f, height = 12;

        static BossSkill parse(JSONObject o) {
            BossSkill k = new BossSkill();
            if (o == null) return k;
            k.kind = o.optString("kind", k.kind);
            k.name = o.optString("name", "");
            k.obj = o.optString("obj", "");
            k.hop = o.optBoolean("hop");
            JSONArray ms = o.optJSONArray("monsters");
            if (ms != null) { k.monsters = new String[ms.length()]; for (int i = 0; i < ms.length(); i++) k.monsters[i] = ms.optString(i); }
            JSONArray fx = o.optJSONArray("fx");
            if (fx != null) k.fx = new String[]{fx.optString(0, "ring"), fx.optString(1, "")};
            JSONArray hs = o.optJSONArray("hits");
            if (hs != null) {
                k.hits = new BossHit[hs.length()];
                for (int i = 0; i < hs.length(); i++) {
                    JSONArray q = hs.optJSONArray(i);
                    k.hits[i] = new BossHit(q.optString(0), (float) q.optDouble(1), (float) q.optDouble(2), (float) q.optDouble(3), (float) q.optDouble(4), q.optString(5, ""));
                }
            }
            k.color = SkillFx.hex(o.optString("color", ""), Color.WHITE);
            k.count = Math.max(1, o.optInt("count", 1));
            k.cd = (float) o.optDouble("cd", k.cd);
            k.tele = (float) o.optDouble("tele", k.tele);
            k.mult = (float) o.optDouble("mult", k.mult);
            k.radius = (float) o.optDouble("radius", k.radius);
            k.spread = (float) o.optDouble("spread", 0);
            k.dur = (float) o.optDouble("dur", k.dur);
            k.tick = (float) o.optDouble("tick", k.tick);
            k.speed = (float) o.optDouble("speed", k.speed);
            k.width = (float) o.optDouble("width", k.width);
            k.step = (float) o.optDouble("step", k.step);
            k.interval = (float) o.optDouble("interval", k.interval);
            k.height = (float) o.optDouble("height", k.height);
            return k;
        }
    }

    /** 빛나는 범위 공격 하나: 종류 · 터지는 때 · 자리(a = -1 이면 용사 자리 ±b) · 예고 · 생김새 */
    static final class BossHit {
        final String k, shape;
        final float at, a, b, tele;

        BossHit(String k, float at, float a, float b, float tele, String shape) {
            this.k = k; this.at = at; this.a = a; this.b = b; this.tele = tele; this.shape = shape;
        }
    }

    /** 단계 몬스터 · 보스 정의 (field-sync.js 의 monForField) */
    static final class MonDef {
        String id = "", name = "", arch = "slime", move = "hop", role = "melee", proj = "";
        int h = 12, projColor = Color.WHITE, main = Color.WHITE, light = Color.WHITE;
        float hp = 10, atk = 1, def, speed = 1, range, shotCd;
        boolean crown, horns;
        BossSkill[] skills = new BossSkill[0];

        static MonDef parse(JSONObject o) {
            if (o == null) return null;
            MonDef m = new MonDef();
            m.id = o.optString("id", "");
            m.name = o.optString("name", "");
            m.arch = o.optString("arch", m.arch);
            m.move = o.optString("move", m.move);
            m.role = o.optString("role", m.role);
            m.proj = o.optString("proj", "");
            m.h = o.optInt("h", m.h);
            m.hp = (float) o.optDouble("hp", m.hp);
            m.atk = (float) o.optDouble("atk", m.atk);
            m.def = (float) o.optDouble("def", 0);
            m.speed = (float) o.optDouble("speed", 1);
            m.range = (float) o.optDouble("range", 0);
            m.shotCd = (float) o.optDouble("shotCd", 0);
            m.projColor = SkillFx.hex(o.optString("projColor", ""), Color.WHITE);
            m.main = SkillFx.hex(o.optString("main", ""), Color.WHITE);
            m.light = SkillFx.hex(o.optString("light", ""), m.main);
            m.crown = o.optBoolean("crown");
            m.horns = o.optBoolean("horns");
            JSONObject sk = o.optJSONObject("skill");
            if (sk != null) m.skills = new BossSkill[]{BossSkill.parse(sk)}; // 예전 앱이 저장해 둔 정보
            JSONArray ks = o.optJSONArray("skills");
            if (ks != null && ks.length() > 0) {
                m.skills = new BossSkill[ks.length()];
                for (int i = 0; i < ks.length(); i++) m.skills[i] = BossSkill.parse(ks.optJSONObject(i));
            }
            return m;
        }
    }

    /** 지금 사냥터 단계 (field-sync.js 의 stageForField): 몬스터 3종 · 보스 · 처치 수 · 동전 값 · 배경 색 */
    static final class StageInfo {
        int n = 1, level = 1, kills, target = 67200, coin = 1, coinCap = 60;
        /** 장비 성장 점수가 모자라 보스가 잠겨 있나 */
        boolean locked;
        /** 한 마리 처치 경험치 (소수) */
        double xp;
        String name = "";
        MonDef[] monsters = new MonDef[0];
        MonDef boss;
        /** 배경: 풀 · 밝은 풀 · 어두운 풀 · 가까운 언덕 · 먼 언덕 (n… = 밤, 0 이면 낮 색을 어둡게) */
        int grass, light, dark, hill, far, nGrass, nLight, nDark, nHill, nFar;
        final java.util.Map<String, ProjDef> projs = new java.util.HashMap<>();

        static StageInfo parse(JSONObject o) {
            if (o == null) return null;
            StageInfo st = new StageInfo();
            st.n = Math.max(1, o.optInt("n", 1));
            st.name = o.optString("name", "");
            st.level = Math.max(1, o.optInt("level", 1));
            st.kills = Math.max(0, o.optInt("kills", 0));
            st.target = Math.max(1, o.optInt("target", st.target));
            st.locked = o.optBoolean("locked", false);
            st.coin = Math.max(1, o.optInt("coin", 1));
            st.xp = Math.max(0, o.optDouble("xp", 0));
            st.coinCap = Math.max(0, o.optInt("coinCap", st.coinCap));
            JSONArray ms = o.optJSONArray("monsters");
            List<MonDef> list = new ArrayList<>();
            if (ms != null) for (int i = 0; i < ms.length(); i++) { MonDef m = MonDef.parse(ms.optJSONObject(i)); if (m != null) list.add(m); }
            st.monsters = list.toArray(new MonDef[0]);
            st.boss = MonDef.parse(o.optJSONObject("boss"));
            JSONObject th = o.optJSONObject("theme");
            if (th != null) {
                st.grass = SkillFx.hex(th.optString("grass", ""), 0);
                st.light = SkillFx.hex(th.optString("light", ""), 0);
                st.dark = SkillFx.hex(th.optString("dark", ""), 0);
                st.hill = SkillFx.hex(th.optString("hill", ""), 0);
                st.far = SkillFx.hex(th.optString("far", ""), 0);
                JSONObject nt = th.optJSONObject("night");
                if (nt != null) {
                    st.nGrass = SkillFx.hex(nt.optString("grass", ""), 0);
                    st.nLight = SkillFx.hex(nt.optString("light", ""), 0);
                    st.nDark = SkillFx.hex(nt.optString("dark", ""), 0);
                    st.nHill = SkillFx.hex(nt.optString("hill", ""), 0);
                    st.nFar = SkillFx.hex(nt.optString("far", ""), 0);
                }
            }
            JSONObject pj = o.optJSONObject("projs");
            if (pj != null) {
                Iterator<String> keys = pj.keys();
                while (keys.hasNext()) { String k = keys.next(); st.projs.put(k, ProjDef.parse(pj.optJSONObject(k))); }
            }
            return st;
        }
    }

    /** 보스 스킬 한 번 (예고 → 발동 → 잠깐 멈춤). spots = 떨어질 자리 · 소환 자리 */
    static final class BossCast {
        String phase = "tele";
        float t, from, dist;
        int dir = 1, puff = -1;
        float[] spots = new float[0];
        boolean done, hit;
    }

    /** 원거리 몬스터 투사체 */
    static final class MobShot {
        String kind = "";
        float x, y, vx, vy, grav, glow, atk, t, life = 3, trailT;
        int color = Color.WHITE, size = 1;
        boolean trail, dead;
    }

    /** 보스 스킬 효과: nova 폭발 · drop 바위/운석 · glob 독액 덩이 · pool 독 웅덩이 · tornado 회오리 · spike 가시 · bolt 낙뢰 · beam 광선 · rise 소환 빛 · hit 빛나는 범위 공격(BossFx) */
    static final class Hazard {
        String kind = "", obj = "";
        float x, y, x0, y0, tx, t, life, delay, r, hitT = -1, T = 1, dur, tick = 0.5f, tickT, speed, w, hgt, seed, atk, mult = 1;
        int color = Color.WHITE, dir = 1;
        boolean done, dead;
        String k = "", shape = "";
        float at, tele, bx, by, x1;
        int n;
        boolean heavy;
    }

    static final class Coin {
        float x, y, vx, vy, t;
        /** 끌려오기 시작한 뒤 흐른 시간 (음수 = 차례를 기다리는 중) */
        float mt;
        /** f = 반짝임 위상, value = 한 닢 값 (사냥터 단계) */
        int f, value = 1;
        boolean magnet, done;
    }

    static final class Chest {
        float x, y = H + 8, vy, t, openT;
        boolean landed;
        String state = "closed", slot = "weapon", weaponType = "", rarity = "common", name = "";
        /** 장비 그림 (item-art.js 가 만든 16×16 격자 + 팔레트, 패널 아이콘과 같은 그림) */
        String artKey = "";
        JSONArray artRows;
        JSONObject artPal;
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

    static final class Ally extends Mover {
        JSONObject gear;
        /** 무기 계열 (원거리면 뒤에서 쏜다) */
        String wt = "sword";
        float tx, delay, phase, atkT, swing, hit;
        boolean walk;
    }

    /** 보스전 자동 시전 한 번 (전투 시간표: 초 · 누구(0 = 나, 1~3 = 파티원) · 피해 · 직업) */
    static final class Cast {
        int sec, who;
        float dmg;
        String job = "";
    }

    /** 연속 시전 (같은 스킬을 잠시 뒤 한 번 더) */
    static final class Echo {
        SkillFx.Auto a;
        float at;
        boolean done;
    }

    /** 보스의 고유 스킬 (boss-moves.js 와 같은 모양) */
    static final class Skill {
        String name = "";
        int color = Color.WHITE;
        boolean rainbow;
        /** 동작 길이 · 몸이 지나가는 길 [초, dx, dy, 용사까지 다가간 비율] 과 그때의 모양 · 발이 땅에 닿는 때 · 공격들 */
        float dur = 1;
        double[][] path = {};
        String[] frames = {};
        float[] land = {};
        Hit[] hits = {};
    }

    /** 공격 하나 (boss-moves.js hits): 종류 · 터지는 때 · 자리 · 예고 시간 · 생김새 */
    static final class Hit {
        String kind = "", shape = "";
        float at, a, b, tele;

        /** 덮는 자리 (boss-moves.js hitSpan). a 가 -1 이면 용사를 노린다 */
        float x0(Move m) {
            return a < 0 ? m.heroX - b : m.lo + (m.hi - m.lo) * a;
        }

        float x1(Move m) {
            return a < 0 ? m.heroX + b : m.lo + (m.hi - m.lo) * b;
        }
    }

    /** 지금 하는 보스 동작 (공격 또는 스킬) */
    static final class Move {
        boolean skill;
        int idx, sec, landN, onCount;
        /** 레이드: 이 동작에서 용사에게 닿은 횟수 */
        int landed;
        Skill def;
        /** 용사까지 다가갈 거리 · 용사가 선 곳 · 무대 왼쪽 끝 ~ 보스 앞 (시작할 때 정한다) */
        float reach, heroX, lo, hi;
        boolean[] done = {}, onHero = {};

        /** 용사가 맞는 공격들. 하나도 안 닿으면 마지막 공격이 닿는다 (boss-moves.js hitsOnHero) */
        void aim() {
            int n = def.hits.length;
            done = new boolean[n];
            onHero = new boolean[n];
            onCount = 0;
            for (int i = 0; i < n; i++) {
                onHero[i] = heroX >= def.hits[i].x0(this) - 4 && heroX <= def.hits[i].x1(this) + 4;
                if (onHero[i]) onCount++;
            }
            if (onCount == 0 && n > 0) {
                onHero[n - 1] = true;
                onCount = 1;
            }
        }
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
        /** 막대에 남겨 둔 잃은 체력 · 다음 김 · 격분 */
        float lagHp, steamT;
        boolean rage;
        String kind, key, name, gate, monster = "green", bossColor = "green", bossName = "", bossArt = "", bossMotion = "", auraKind = "";
        int auraA, auraB;
        int skyTop, skyBottom, ground, accent;
        String[] gems = {"ruby"};
        long arriveAt, startAt, endsAt;
        float T, fromSec, hp, left, bossX, deadT, hurt, extra;
        /** 쓰러진 자리 (보스 몸이 움직이니 그 순간의 dx) */
        float deadDx;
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
        /** 보스전 자동 시전 시각표 (초 순)와 그 스킬 모양 (직업 → 스킬) */
        Cast[] casts = new Cast[0];
        int castIdx;
        final java.util.Map<String, SkillFx.Auto> castSkills = new java.util.HashMap<>();
        /** 레이드: 용사가 맞는 시각표 {동작 초, 맞는 초, 피해(0 = 회피), 남은 체력} · 쓰러지는 초(-1 = 안 쓰러짐) · 들어오기 전 체력 */
        float[][] wounds = new float[0][];
        float fall = -1, hpBefore = -1;

        float[] woundAt(int sec) {
            for (float[] w : wounds) if ((int) w[0] == sec) return w;
            return null;
        }
    }

    private static Field instance;
    /** 테스트에서 시간을 앞당길 때 (실제 시각 + 이 값) */
    static volatile long wallOffset;

    /** 지금 시각 (던전 · 레이드 · 보스 시간표는 앱과 같은 실제 시각을 쓴다) */
    static long wall() {
        return System.currentTimeMillis() + wallOffset;
    }

    static synchronized Field get(Context c) {
        if (instance == null) Lang.load(c.getApplicationContext());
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
    String name = Lang.t("용사"), chatter = Lang.t("오늘도 힘내요!");
    JSONObject gear = new JSONObject();
    // 풀세트 이펙트 (set-fx.js setFxOf → gear.setFx): 무늬 · 세트 장식 색 · 보석 색. 풀세트가 아니면 null
    String setFxKind;
    int setFxC1, setFxC2;
    // 직업 · 장비가 정한 전투 방식 (heroStats 와 같은 값): 기본 공격, 무기 계열별 공격(파티원), 패시브, 원소 빛깔, 자동 시전 스킬
    SkillFx.Attack attack = SkillFx.Attack.sword();
    final java.util.Map<String, SkillFx.Attack> attacks = new java.util.HashMap<>();
    float aspd, move, regen, leech, dodge, onKill, multicast;
    int shotGlow;
    final List<SkillFx.Auto> autos = new ArrayList<>();
    String autoSig = "";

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
    /** 스킬 이펙트 · 원거리 투사체 · 맞은 자리 빛 · 연속 시전 대기 */
    final List<SkillFx.Fx> skillFx = new ArrayList<>();
    final List<SkillFx.Shot> shots = new ArrayList<>();
    final List<SkillFx.HitFx> hitFx = new ArrayList<>();
    final List<Echo> echo = new ArrayList<>();
    // 사냥터 단계 (field-stages.js): 지금 단계 · 나와 있는 보스 · 보스 등장 경고 · 쓰러뜨리고 단계가 오르기를 기다리는 단계
    StageInfo stage;
    int stageN = 1, bossDown;
    Slime boss;
    float bossCall;
    /** 몬스터 투사체 · 보스 스킬 효과 · 소환된 부하(몬스터 목록을 도는 중에는 넣지 않고 한 바퀴 끝나면) */
    final List<MobShot> mobShots = new ArrayList<>();
    final List<Hazard> hazards = new ArrayList<>();
    final List<Slime> summonQ = new ArrayList<>();
    /** 스킬이 세운 벽 [x0, x1] (몬스터 · 몬스터 투사체를 막는다, 프레임마다 다시) · 미끼(눈사람) 자리 · 몬스터 번호 · 프레임 번호 */
    final List<float[]> walls = new ArrayList<>();
    float tauntX, tauntT = -99;
    int mobUid;
    long frame;
    String bubble;
    float bubbleT, bubbleLife;
    /** 흔들림 · 번쩍임 줄이기 (설정) · 순간 멈춤 남은 시간 · 마지막 멈춤 · 보스가 떨어질 자리 */
    boolean calmFx;
    float stopT, stopAt = -99, bossX = Float.NaN;
    float time, spawnT = 2.5f, shake, flash, fade, chatterT = 40;
    int flashColor = Color.WHITE;
    Float fadeCx;
    int kills, nextKing = 20;

    // 앱에 알릴 사냥 기록 (동전은 금액, 사냥터 처치 = 지금 단계에서 잡은 수, 보스 = 쓰러뜨린 단계 보스의 단계)
    int rKills, rKings, rCoins, rFaints, rDgKills, rFieldKills, rBoss;
    private long last;
    private long lastSave;

    /** 용사가 화면에서 사냥한 시간(초): 그동안은 실제 처치 수와 계산값 중 큰 쪽으로 친다 (앱 엔진). 안 보이는 동안은 엔진이 계산값으로 */
    float rVisSec;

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
        // 안 보이던 동안의 사냥은 앱 엔진이 시간으로 계산한다 (24시간 방치형). 여기서는 화면 속 사냥만
        if (last == 0) { last = nowMs; return; }
        long gap = nowMs - last;
        if (gap <= 0) return;
        last = nowMs;
        if (gap > 3000) catchUp(gap / 1000f);
        float rem = Math.min(gap / 1000f, 0.25f);
        float ran = 0;
        while (rem > 0.0001f) {
            float dt = Math.min(0.05f, rem);
            step(dt);
            rem -= dt;
            ran += dt;
        }
        if (huntingNow()) rVisSec += ran;
        if (nowMs - lastSave > 5000) { lastSave = nowMs; save(); }
    }

    /** 장면 이름 (위젯이 따라 그릴 단위) */
    synchronized String sceneSig() {
        if ("inn".equals(scene)) return "inn:" + room + (food != null ? ":eat" : hero.state.equals("sleep") ? ":sleep" : "");
        if ("dungeon".equals(scene) && place != null) return "dungeon:" + place.kind + (place.dead ? ":down" : "");
        return scene;
    }

    /** 지금 사냥터에서 사냥 중인가 (여관 · 던전 · 이동 중 · 쓰러짐은 아니다) */
    boolean huntingNow() {
        return "field".equals(scene) && seq == null && !"faint".equals(hero.state);
    }

    /** 아무도 안 보는 동안 지난 시간: 여관 회복은 시간만큼, 사냥터는 정리 */
    private void catchUp(float sec) {
        if (seq != null && "inn".equals(seq.kind) && ("wake".equals(seq.phase) || "rest".equals(seq.phase))) {
            hero.hp = Math.min(maxHp, hero.hp + maxHp * INN_REGEN * sec);
        } else if ("field".equals(scene) && seq == null) {
            // 사냥터는 정리 (단계 보스는 남는다: 스킬은 처음부터)
            Iterator<Slime> it = slimes.iterator();
            while (it.hasNext()) {
                Slime s = it.next();
                if (s.dead || !"boss".equals(s.kind)) it.remove();
                else { s.cast = null; s.skillT = BOSS_FIRST; }
            }
            coins.clear();
            mobShots.clear();
            hazards.clear();
            if (hero.state.equals("faint")) startInn();
        }
        time += Math.min(sec, 5);
    }

    private void step(float dt) {
        // 순간 멈춤: 멈춘 만큼 이 걸음의 시간에서 뺀다
        if (stopT > 0) {
            float u = Math.min(dt, stopT);
            stopT -= u;
            dt -= u;
        }
        time += dt;
        updateHero(dt);
        autoLogic(dt);
        updateSlimes(dt);
        stageBossLogic(dt);
        updateMobShots(dt);
        updateHazards(dt);
        updateSkillFx(dt);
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
        addText(text, x, y, color, scale, vy, life, delay, false);
    }

    /** stack: 같은 자리에 막 뜬 숫자가 있으면 그 위로 (여러 번 맞을 때 숫자가 겹치지 않게) */
    void addText(String text, float x, float y, int color, int scale, float vy, float life, float delay, boolean stack) {
        if (stack) {
            for (int k = 0; k < 4 && textNear(x, y); k++) y += 6;
        }
        Txt t = new Txt();
        t.text = text; t.x = x; t.y = y; t.color = color; t.scale = scale; t.vy = vy; t.life = life; t.t = -delay;
        texts.add(t);
        if (texts.size() > 50) texts.remove(0);
    }

    private boolean textNear(float x, float y) {
        for (Txt t : texts) if (t.t < 0.3f && Math.abs(t.x - x) < 9 && Math.abs(t.y - y) < 5 * t.scale) return true;
        return false;
    }

    void addText(String text, float x, float y, int color, int scale) { addText(text, x, y, color, scale, 22, 1f, 0); }

    void addLabel(String text, float x, float y, int color, float life, float size) {
        addLabel(text, x, y, color, life, size, 6, false);
    }

    /** stack: 아직 떠 있는 라벨과 겹치면 한 줄 위로 (스킬 이름이 연달아 뜰 때) */
    void addLabel(String text, float x, float y, int color, float life, float size, float vy, boolean stack) {
        if (stack) {
            for (int k = 0; k < 4 && labelNear(x, y); k++) y += 5;
        }
        Lbl l = new Lbl();
        l.text = text; l.x = x; l.y = y; l.color = color; l.life = life; l.vy = vy; l.size = size;
        labels.add(l);
        if (labels.size() > 12) labels.remove(0);
    }

    private boolean labelNear(float x, float y) {
        for (Lbl l : labels) if (l.t < l.life - 0.15f && Math.abs(l.x - x) < 36 && Math.abs(l.y - y) < 5) return true;
        return false;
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
        if (Lang.en) return "";
        if (w == null || w.isEmpty()) return "로";
        char c = w.charAt(w.length() - 1);
        if (c < 0xac00 || c > 0xd7a3) return "로";
        int jong = (c - 0xac00) % 28;
        return jong == 0 || jong == 8 ? "로" : "으로";
    }

    /* ── 사냥 ─────────────────────────────── */

    /** 몬스터 하나 (battle.js 의 newMob): 나는 몬스터는 공중에서, 나머지는 땅에서 */
    private Slime newMob(String color, String arch, String move, int archH, String role, String kind, int size, float hp, float atkV, float defV) {
        boolean fly = "fly".equals(move);
        Slime m = new Slime();
        m.color = color;
        m.arch = arch;
        m.move = move;
        m.archH = archH;
        m.role = role;
        m.kind = kind;
        m.size = size;
        m.hp = hp;
        m.maxHp = hp;
        m.atk = atkV;
        m.def = defV;
        m.y = fly ? 5 : 0;
        m.shotT = rand(0.6f, 1.4f);
        m.alt = fly ? rand(4, 7) : 0;
        m.phase = rand(0, 6.28f);
        m.hopT = rand(0.2f, 0.8f);
        m.onGround = !fly;
        m.uid = ++mobUid;
        return m;
    }

    /** 단계 몬스터 정의 → 몬스터. 왕 = 크기 2 · 체력 6배 · 공격 1.6배 */
    Slime stageMob(MonDef d, String kind) {
        boolean king = "king".equals(kind);
        Slime m = newMob(d.id, d.arch, d.move, d.h, d.role, kind, king ? 2 : 1, Math.round(d.hp * (king ? 6 : 1)), d.atk * (king ? 1.6f : 1), d.def);
        m.name = d.name;
        m.speed = d.speed;
        m.range = d.range;
        m.shotCd = d.shotCd;
        m.proj = d.proj;
        m.projColor = d.projColor;
        m.main = d.main;
        m.light = d.light;
        return m;
    }

    /** 슬라임 (요일 던전 · 보물 슬라임 · 예전 사냥터) */
    private Slime slimeMob(String color, String kind, int size, float hp, float atkV, float defV) {
        return newMob(color, "slime", "hop", 12, "melee", kind, size, hp, atkV, defV);
    }

    void spawnSlime(boolean forceKing) {
        float[] b = bounds();
        boolean fromLeft = !"dungeon".equals(scene) && rnd.nextBoolean();
        Slime s;
        if ("dungeon".equals(scene) && place != null) {
            // 요일 던전: 그 던전의 슬라임 (용사 레벨 기준)
            s = legacySlime(place.monster, "normal");
        } else if (stage != null && stage.monsters.length >= 3) {
            // 사냥터: 지금 단계 몬스터 (근거리 A 40% · 근거리 B 35% · 원거리 25%), 보물 슬라임 (메탈 4% · 황금 4%), 정해진 마리수마다 왕
            int SL = stage.level;
            float r = rnd.nextFloat();
            if (forceKing) s = stageMob(stage.monsters[0], "king");
            else if (r < 0.04f) s = slimeMob("metal", "metal", 1, 4 + SL / 3, (3 + 1.4f * SL) * 0.8f, SL * 0.4f);
            else if (r < 0.08f) s = slimeMob("gold", "gold", 1, 16 + 8 * SL, 3 + 1.4f * SL, SL * 0.4f);
            else {
                float q = rnd.nextFloat();
                s = stageMob(stage.monsters[q < 0.4f ? 0 : q < 0.75f ? 1 : 2], "normal");
            }
        } else if (forceKing) {
            s = legacySlime(level < 5 ? "green" : level < 10 ? "blue" : level < 15 ? "red" : "purple", "king");
        } else {
            // 예전 사냥터 (단계 정보를 아직 못 받았을 때): 레벨에 따라 슬라임 색
            float r = rnd.nextFloat();
            if (r < 0.04f) s = legacySlime("metal", "metal");
            else if (r < 0.08f) s = legacySlime("gold", "gold");
            else {
                List<String> pool = new ArrayList<>();
                pool.add("green"); pool.add("green");
                if (level >= 3) { pool.add("blue"); pool.add("blue"); }
                if (level >= 6) { pool.add("red"); pool.add("red"); }
                if (level >= 10) pool.add("purple");
                s = legacySlime(pool.get(rnd.nextInt(pool.size())), "normal");
            }
        }
        s.x = fromLeft ? b[0] - 20 * s.size : b[1] + 20 * s.size;
        s.face = fromLeft ? 1 : -1;
        slimes.add(s);
        if ("king".equals(s.kind)) {
            shake = Math.max(shake, 2);
            addText("KING!", fromLeft ? 30 : W - 30, 26, 0xffffd447, 2);
        }
    }

    /** 용사 레벨 기준 슬라임 (색마다 체력 · 공격 배수) */
    private Slime legacySlime(String color, String kind) {
        float thp = 1, tatk = 1;
        switch (color) {
            case "blue": thp = 1.4f; tatk = 1.1f; break;
            case "red": thp = 1.2f; tatk = 1.5f; break;
            case "purple": thp = 1.8f; tatk = 1.3f; break;
            case "metal": tatk = 0.8f; break;
            default: break;
        }
        boolean king = "king".equals(kind);
        float hp = Math.round((16 + 8 * level) * thp * (king ? 6 : 1));
        if ("metal".equals(kind)) hp = 4 + level / 3f;
        return slimeMob(color, kind, king ? 2 : 1, hp, (3 + 1.4f * level) * tatk * (king ? 1.6f : 1), level * 0.4f);
    }

    private float[] rollHeroDamage(float mult) {
        boolean c = rnd.nextFloat() < crit;
        float amount = atk * rand(0.85f, 1.15f) * (c ? critMult : 1) * mult;
        return new float[]{amount, c ? 1 : 0};
    }

    /** 근접(전사): 앞의 적을 베고 밀쳐낸다 */
    private void heroStrike() {
        float reach = attack.range + 8;
        boolean hit = false;
        for (Slime s : slimes) {
            if (s.dead) continue;
            float dx = (s.x - hero.x) * hero.face;
            if (dx > -6 && dx < reach + s.size * 8 && Math.abs(s.y - hero.y) < 14 * s.size) {
                damageSlime(s, rollHeroDamage(attack.mult), hero.face);
                hit = true;
            }
        }
        if (hit) shake = Math.max(shake, 0.5f);
    }

    /* ── 손맛 (battle.js 와 같은 규칙) ─────────────────────────────── */

    /** 순간 멈춤: 큰 한 방에만 (1.2초에 한 번까지, force 는 보스 · 왕 처치) */
    void hitStop(float sec, boolean force) {
        if (calmFx || (!force && time - stopAt < 1.2f)) return;
        stopAt = time;
        stopT = Math.max(stopT, sec);
    }

    /** 막대에 남겨 둔 잃은 체력: LAG_HOLD 동안 그대로 있다가 빠진다 */
    private void lagStep(Slime s, float dt) {
        if (!(s.lagHp > s.hp)) { s.lagHp = s.hp; return; }
        if (s.lagT > 0) s.lagT -= dt;
        else s.lagHp = Math.max(s.hp, s.lagHp - s.maxHp * LAG_DRAIN * dt);
    }

    private void lagStep(Hero h, float dt) {
        if (!(h.lagHp > h.hp)) { h.lagHp = h.hp; return; }
        if (h.lagT > 0) h.lagT -= dt;
        else h.lagHp = Math.max(h.hp, h.lagHp - maxHp * LAG_DRAIN * dt);
    }

    private void lagHit(Hero h) {
        if (!(h.lagHp > h.hp)) { h.lagHp = h.hp; h.lagT = LAG_HOLD; }
    }

    /** 맞은 몸의 눌림 (+ 납작 · − 길쭉): 처음 가장 크고 한 번 되튄 뒤 돌아온다. 큰 몬스터는 조금만 */
    static float hitSquash(float hitT, int size) {
        if (!(hitT > 0)) return 0;
        float t = HIT_T - hitT;
        return (size > 1 ? 0.09f : 0.22f) * (float) (Math.exp(-t * 9) * Math.cos(t * 24));
    }

    /** 심장 박동 (1초에 두근 한 번, 두 박 사이 0.14초): 0~1 */
    static float heartBeat(float t) {
        float u = t - (float) Math.floor(t);
        return u < 0.14f ? 1 - u / 0.14f : u < 0.32f ? 1 - (u - 0.14f) / 0.18f : 0;
    }

    /** 격분한 보스의 붉은 맥박 (1초에 3번): 0~1 */
    float ragePulse(float t) {
        return calmFx ? 0.5f : 0.5f + 0.5f * (float) Math.sin(t * Math.PI * 6);
    }

    /** 격분을 막 시작했다: 한 번 알린다 (세기는 그대로) */
    private void rageStart(float x, float y) {
        float d = Math.signum(hero.x - x);
        addLabel(Lang.t("격분!"), x + (d != 0 ? d : 1) * 28, 24, 0xffff6d6d, 1.4f, 1.1f, 4, true);
        burst(x, y - 8, 0xffff4d6d, 12, 80, 80, 0.5f, 1);
    }

    /** 격분한 보스 머리 양쪽의 김 */
    private void steam(float x, float y) {
        for (int d = -1; d <= 1; d += 2) {
            Part p = new Part();
            p.x = x + d * 6; p.y = y; p.vx = d * rand(14, 26); p.vy = rand(10, 18); p.life = rand(0.35f, 0.5f);
            p.color = 0xb3ffd6ce; p.size = 2; p.puff = true;
            parts.add(p);
        }
        trimParts();
    }

    /** 하늘에서 떨어지는 보스: 땅에 닿으면 납작하게 눌렸다 일어선다 */
    private void dropBoss(Slime s, float dt) {
        float ground = "fly".equals(s.move) ? s.alt : 0;
        s.vy -= GRAVITY * dt;
        s.y += s.vy * dt;
        if (s.y > ground) return;
        s.y = ground;
        s.vy = 0;
        s.drop = false;
        s.entered = true;
        s.onGround = !"fly".equals(s.move);
        s.squash = 0.2f;
        s.hitT = HIT_T;
        shake = Math.max(shake, 6);
        for (int d = -1; d <= 1; d += 2) for (int i = 0; i < 4; i++) dustCloud(s.x + d * 8, -d);
        burst(s.x, 3, s.tint, 12, 110, 50, 0.45f, 1);
        addHitFx("magic", s.x, 5, s.tint, 0.35f);
        float d = Math.signum(hero.x - s.x);
        addText("BOSS!", clamp(s.x + (d != 0 ? d : 1) * 36, 20, W - 20), 24, 0xffff4d6d, 2, 6, 1.6f, 0);
        if (Math.abs(hero.x - s.x) < 26) hero.invuln = Math.max(hero.invuln, 0.8f);
    }

    /** 보스가 떨어질 자리: 용사 반대편 */
    private float bossLanding() {
        float[] b = bounds();
        return hero.x > (b[0] + b[1]) / 2 ? b[0] + 34 : b[1] - 34;
    }

    void damageSlime(Slime s, float[] roll, int dir) {
        damageSlime(s, roll, dir, true, 0);
    }

    void damageSlime(Slime s, float[] roll, int dir, boolean knock, int color) {
        damageSlime(s, roll, dir, knock, color, true);
    }

    /**
     * 적에게 피해. knock = 밀쳐내기(전사의 근접 공격), color = 스킬 피해 숫자 색 (0 이면 흰색), share = 영혼 결속으로 나눠 주기.
     * 약화(vuln) 중이면 더 아프다
     */
    void damageSlime(Slime s, float[] roll, int dir, boolean knock, int color, boolean share) {
        boolean c = roll[1] > 0;
        SkillFx.Status st = s.st;
        float amount = roll[0];
        if (st.vuln > 0) amount *= 1 + st.vulnV;
        int dmg = "metal".equals(s.kind) ? (c ? 2 : 1) : Math.max(1, Math.round(amount - s.def * 0.5f));
        if (!(s.lagHp > s.hp)) { s.lagHp = s.hp; s.lagT = LAG_HOLD; }
        s.hp -= dmg;
        s.hitT = HIT_T;
        if (dir != 0) s.hitDir = dir;
        s.flash = 0.12f;
        s.lastHurt = time;
        if (knock && s.cast == null) {
            // 큰 몬스터는 덜 밀리고, 보스는 거의 밀리지 않는다 (스킬을 쓰는 중에는 꿈쩍도 안 함)
            boolean isBoss = "boss".equals(s.kind);
            boolean big = s.size > 1;
            s.vx = dir * (isBoss ? 20 : big ? 40 : 95);
            s.vy = isBoss ? 30 : big ? 55 : 105;
            s.onGround = false;
            s.stagger = isBoss ? 0.15f : 0.35f;
        }
        addText(c ? dmg + "!" : String.valueOf(dmg), s.x + rand(-3, 3), s.y + 12 * s.size + 2, c ? 0xffffd447 : color != 0 ? color : Color.WHITE, c ? 2 : 1, 22, 1f, 0, true);
        if (c) {
            shake = Math.max(shake, 3);
            burst(s.x, s.y + 6 * s.size, Color.WHITE, 6, 60, 60, 0.35f, 1);
        }
        if (leech > 0 && !"metal".equals(s.kind)) healHero(dmg * leech);
        // 영혼 결속: 묶인 다른 적도 나눠 받는다 (나눠 받은 피해는 다시 나누지 않는다)
        if (share && st.link > 0) {
            for (int i = 0; i < slimes.size(); i++) {
                Slime o = slimes.get(i);
                if (o == s || o.dead || !(o.st.link > 0) || o.st.linkG != st.linkG) continue;
                damageSlime(o, new float[]{dmg * st.linkV + o.def * 0.5f, 0}, dir, false, 0xff7fe3ff, false);
            }
        }
        if (s.hp <= 0 && !s.dead) killSlime(s);
    }

    /** 체력 회복 (흡혈 · 처치 회복): 조금씩 모아서 숫자로 */
    void healHero(float amount) {
        Hero h = hero;
        if (!(amount > 0) || "faint".equals(h.state)) return;
        float before = h.hp;
        h.hp = Math.min(maxHp, h.hp + amount);
        h.healAcc += h.hp - before;
        if (h.healAcc >= 1 && time - h.healShown > 0.7f) {
            addText("+" + Math.round(h.healAcc), h.x + 8, h.y + 18, 0xff6fdc8c, 1, 22, 0.9f, 0);
            h.healAcc = 0;
            h.healShown = time;
        }
    }

    private double xpFloat, xpFloatAt = -9;

    private void killSlime(Slime s) {
        s.dead = true;
        s.deadT = 0;
        // 조각은 맞은 쪽으로 튄다
        for (int i = 0; i < 5 * s.size; i++) {
            Part q = new Part();
            q.x = s.x; q.y = s.y + rand(3, 9) * s.size; q.vx = (s.hitDir != 0 ? s.hitDir : 1) * rand(40, 120); q.vy = rand(30, 90); q.life = rand(0.3f, 0.5f);
            q.color = i % 2 != 0 ? mobMain(s) : mobLight(s); q.size = s.size; q.grav = true;
            parts.add(q);
        }
        if ("king".equals(s.kind)) hitStop(0.1f, true);
        // 현상금 표식: 쓰러지면 터지면서 주변 적에게 피해, 동전을 더 떨어뜨린다
        boolean bounty = s.st.mark > 0;
        if (bounty) {
            s.st.mark = 0;
            burst(s.x, s.y + 6, 0xffffd447, 14, 80, 90, 0.5f, 1);
            addHitFx("magic", s.x, s.y + 6, 0xffffd447, 0.35f);
            shake = Math.max(shake, 2);
            for (int i = 0; i < slimes.size(); i++) {
                Slime o = slimes.get(i);
                if (o == s || o.dead || Math.abs(o.x - s.x) > 16) continue;
                int d = (int) Math.signum(o.x - s.x);
                damageSlime(o, new float[]{atk * s.st.markM, 0}, d != 0 ? d : 1, false, 0xffffd447);
            }
        }
        if (onKill > 0) healHero(maxHp * onKill);
        burst(s.x, s.y + 5 * s.size, mobMain(s), 10 * s.size, 70 * s.size, 110, 0.7f, s.size);
        burst(s.x, s.y + 5 * s.size, mobLight(s), 5 * s.size, 60, 90, 0.5f, 1);
        kills += 1;
        if ("dungeon".equals(scene) && place != null) {
            // 던전에서는 동전 대신 반짝임. 보석은 정해진 때(정산과 같은 계산)에 따로 나온다
            sparkle(s.x, s.y + 6, Color.WHITE, 4);
            rKills += 1;
            if (!place.boss) rDgKills += 1;
            return;
        }
        boolean isBoss = "boss".equals(s.kind);
        int n = isBoss ? randi(20, 28) : "king".equals(s.kind) ? randi(10, 14) : "metal".equals(s.kind) ? randi(5, 8) : "gold".equals(s.kind) ? randi(4, 6) : randi(1, 2);
        // 동전 한 닢 값은 단계가 오를수록 오른다
        int value = stage != null ? stage.coin : 1;
        int extra = bounty ? randi(2, 3) : 0;
        for (int i = 0; i < n + extra; i++) {
            Coin c = new Coin();
            c.x = s.x; c.y = s.y + 6; c.vx = rand(-45, 45); c.vy = rand(90, 150); c.f = randi(0, 1); c.value = value;
            coins.add(c);
        }
        rKills += 1;
        rFieldKills += 1;
        // 처치 경험치 숫자: 1이 안 되는 몫은 모아서, 한꺼번에 잡으면 합쳐서
        if (stage != null) xpFloat += stage.xp;
        if (xpFloat >= 1 && time - xpFloatAt > 0.35) {
            int whole = (int) xpFloat;
            addText("+" + whole + " EXP", s.x, s.y + 20, 0xff7fe3ff, 1, 22, 0.9f, 0);
            xpFloat -= whole;
            xpFloatAt = time;
        }
        if ("king".equals(s.kind)) {
            rKings += 1;
            shake = Math.max(shake, 5);
            addText("KING DOWN!", s.x, s.y + 30, 0xffffd447, 2, 22, 1.6f, 0);
        }
        if (isBoss) bossDefeated(s);
    }

    /** 단계 보스를 쓰러뜨렸다: 앱이 기록을 가져가면 다음 단계로 (보상 상자는 엔진 보상으로 하늘에서 떨어진다) */
    private void bossDefeated(Slime s) {
        boss = null;
        bossDown = stageN;
        rBoss = stageN;
        hazards.clear();
        mobShots.clear();
        hitStop(0.2f, true);
        shake = Math.max(shake, 8);
        flash = 0.5f;
        flashColor = s.tint;
        burst(s.x, s.y + 10, 0xffffd447, 26, 110, 140, 0.9f, 2);
        sparkle(s.x, 6, 0xffffd447, 24);
        addText("BOSS DOWN!", s.x, s.y + 34, 0xffffd447, 2, 8, 2.2f, 0);
    }

    /** 몬스터 대표 색 · 밝은 색 (터질 때 조각, battle.js 의 mobMain · mobLight) */
    static int mobMain(Slime s) {
        return s.main != 0 ? s.main : slimeMain(s.color);
    }

    static int mobLight(Slime s) {
        if (s.light != 0) return s.light;
        return s.main != 0 ? s.main : slimeLight(s.color);
    }

    /** 슬라임 밝은 색 (sprites.js 의 SLIME_COLORS · MONSTER_COLORS 의 l) */
    static int slimeLight(String color) {
        switch (color == null ? "" : color) {
            case "blue": return 0xffb3dcff;
            case "red": return 0xffffb3b3;
            case "purple": return 0xffe1ccff;
            case "metal": return 0xffffffff;
            case "gold": return 0xfffff3a8;
            case "amber": return 0xffffe0b3;
            case "poison": return 0xffe4ffb0;
            case "frost": return 0xffffffff;
            case "abyss": return 0xff5a7bd6;
            case "shadow": return 0xff6a4f8f;
            default: return 0xffa6f0a0;
        }
    }

    static int slimeMain(String color) {
        switch (color == null ? "" : color) {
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

    /** 몬스터와 부딪힘 */
    void hitHero(Slime s) {
        hurtHero(s.atk, 1, s.x, s.size > 1, false, false, 0, s);
    }

    /**
     * 용사가 맞는다 (battle.js 의 hurtHero). x = 때린 쪽, heavy = 왕 · 보스(크게 튕김), ranged = 투사체(조금 튕김),
     * dot = 지속 피해(튕김 · 무적 없음), color = 지속 피해 숫자 색, src = 부딪힌 몬스터 (반대로 튕겨 나간다. 보스는 그대로)
     */
    void hurtHero(float atkV, float mult, float x, boolean heavy, boolean ranged, boolean dot, int color, Slime src) {
        Hero h = hero;
        boolean push = src != null && !"boss".equals(src.kind);
        // 회피: 피해 · 넉백 없이 (부딪힌 몬스터만 튕겨 나간다)
        if (dodge > 0 && rnd.nextFloat() < dodge) {
            if (!dot) h.invuln = 0.6f;
            if (push) {
                int d = (int) Math.signum(h.x - src.x);
                if (d == 0) d = src.face != 0 ? -src.face : 1;
                src.vx = -d * 50;
                src.vy = 70;
                src.onGround = false;
            }
            addText("MISS", h.x, h.y + 26, 0xff9fd8ff, 1, 22, 0.8f, 0);
            return;
        }
        float raw = atkV * mult * rand(0.8f, 1.2f);
        int dmg = Math.max(1, Math.round((raw * 100) / (100 + def * 4)));
        lagHit(h);
        h.hp -= dmg;
        h.lastHit = time;
        if (heavy && !dot) hitStop(0.07f, false);
        int dir = (int) Math.signum(h.x - x);
        if (dir == 0 && src != null) dir = -src.face;
        if (dir == 0) dir = 1;
        if (dot) {
            h.hitFlash = 0.06f;
            addText(String.valueOf(dmg), h.x + rand(-3, 3), h.y + 22, color != 0 ? color : 0xffff8fa3, 1, 22, 0.7f, 0, true);
        } else {
            h.invuln = 1f;
            h.hitFlash = 0.1f;
            // 넉백: 맞은 반대 방향으로 튕겨 나간다
            h.vx = dir * (heavy ? 170 : ranged ? 70 : 125);
            h.vy = heavy ? 150 : ranged ? 70 : 120;
            h.face = -dir;
            setState("hurt");
            addText(String.valueOf(dmg), h.x + rand(-2, 2), h.y + 24, 0xffff4d6d, heavy ? 2 : 1);
            shake = Math.max(shake, heavy ? 4 : 2);
            dust(h.x, 5);
        }
        if (push && !dot) {
            src.vx = -dir * 45;
            src.vy = 60;
            src.onGround = false;
        }
        if (h.hp <= 0) {
            h.hp = 0;
            setState("faint");
            h.vx = dir * 60;
            rFaints += 1;
            addLabel(Lang.t("쓰러졌다…"), h.x, 26, 0xffff8fa3, 2.2f, 1);
        }
    }

    /** 보스 스킬 · 투사체에 맞을 수 있는 때 (사냥터에서 깨어 있고 무적이 아닐 때). dot = 지속 피해는 무적과 상관없이 */
    boolean canHurtHero(boolean dot) {
        return "field".equals(scene) && seq == null && !"faint".equals(hero.state) && !heroDodging() && (dot || hero.invuln <= 0);
    }

    /** 용사가 스킬로 움직이는 중(돌진 · 도약)이거나 막 끝난 참: 이때는 몬스터에 부딪혀도 다치지 않는다 */
    boolean heroDodging() {
        return (hero.mvLock > 0 && !hero.mvHold) || hero.graceT > 0;
    }

    private void updateHero(float dt) {
        Hero h = hero;
        h.t += dt;
        h.anim += dt;
        h.invuln = Math.max(0, h.invuln - dt);
        h.atkCd = Math.max(0, h.atkCd - dt);
        h.hitFlash = Math.max(0, h.hitFlash - dt);
        lagStep(h, dt);
        h.chew = Math.max(0, h.chew - dt);
        h.kite = Math.max(0, h.kite - dt);
        h.castT = Math.max(0, h.castT - dt);
        h.graceT = Math.max(0, h.graceT - dt);
        h.vy -= GRAVITY * dt;
        h.y += h.vy * dt;
        if (h.y <= 0) { h.y = 0; h.vy = 0; }
        h.x += h.vx * dt;
        if (h.y == 0) h.vx *= (float) Math.exp(-8 * dt);
        if (Math.abs(h.vx) < 1) h.vx = 0;
        float[] b = bounds();
        h.x = clamp(h.x, b[0], b[1]);
        h.walking = false;
        // 패시브 · 장비의 초당 체력 회복 (여관 · 쓰러짐 제외)
        if (regen > 0 && !"faint".equals(h.state) && !"sleep".equals(h.state) && !"inn".equals(scene) && h.hp < maxHp) {
            h.hp = Math.min(maxHp, h.hp + maxHp * regen * dt);
        }
        // 스킬로 움직이는 중(돌진 · 도약 · 순간이동): 스킬이 정한 자리에 있다
        if (h.mvLock > 0) {
            h.mvLock = Math.max(0, h.mvLock - dt);
            // 돌진 · 도약이 끝난 직후 잠깐은 부딪혀도 다치지 않는다 (착지하자마자 튕겨 나가지 않게)
            if (h.mvLock == 0 && !h.mvHold) h.graceT = 0.5f;
            h.y = h.mvY;
            h.vx = 0;
            h.vy = 0;
            if ("attack".equals(h.state) || "hurt".equals(h.state)) setState("idle");
            if (bossScene() && seq == null) bossStep(dt);
            return;
        }
        // 레이드에서 쓰러지면 전투가 끝날 때까지 누워 있는다
        if ("faint".equals(h.state) && seq == null && !bossScene()) { if (h.t > 2.2f) startInn(); return; }
        if (seq != null) { stepSeq(dt); return; }
        if (bossScene()) { bossStep(dt); return; }
        if ("hurt".equals(h.state)) { if (h.t > 0.4f && h.y == 0) setState("idle"); return; }
        if ("attack".equals(h.state)) {
            float dur = h.atkDur > 0 ? h.atkDur : 0.36f;
            if (!h.hitDone && h.t >= dur / 3) {
                h.hitDone = true;
                if (attack.melee()) heroStrike();
                else fireShot(h.shotTarget != null && !h.shotTarget.dead ? h.shotTarget : nearestSlime(), false);
            }
            if (h.t >= dur) setState("idle");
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
            Slime target = nearestSlime();
            if (target != null) {
                float dx = target.x - h.x;
                float dist = Math.abs(dx);
                h.face = dx >= 0 ? 1 : -1;
                if (attack.melee()) {
                    // 전사: 붙어서 베고 밀쳐낸다
                    float reach = attack.range + target.size * 6;
                    if (dist <= reach) {
                        if (h.atkCd <= 0 && h.y == 0) { startAttack(target); return; }
                    } else {
                        tx = target.x - Math.signum(dx) * (reach - 4);
                    }
                } else {
                    // 마법사 · 거너 · 궁수: 사거리 안에서 쏘고, 너무 붙으면 조금 물러선다 (끝에 몰리면 그 자리에서 쏜다)
                    float range = attack.range + target.size * 4;
                    float close = Math.min(20, attack.range * 0.4f) + target.size * 4;
                    if (h.kite > 0 || dist < close) {
                        float back = clamp(h.x - Math.signum(dx) * 24, b[0], b[1]);
                        if (Math.abs(back - h.x) > 3) {
                            if (h.kite <= 0) h.kite = 0.7f;
                            tx = back;
                        } else {
                            h.kite = 0;
                        }
                    }
                    if (tx == null) {
                        if (dist <= range) {
                            if (h.atkCd <= 0 && h.y == 0) { startAttack(target); return; }
                        } else {
                            tx = target.x - Math.signum(dx) * range * 0.8f;
                        }
                    }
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
            h.x = clamp(h.x + dir * heroSpeed() * dt, b[0], b[1]);
            h.walking = true;
        }
    }

    /* ── 기본 공격 · 자동 시전 스킬 · 투사체 (battle.js 와 같은 규칙) ─────────────────────────────── */

    /** 이동 속도 (이동 속도 옵션) */
    float heroSpeed() { return HERO_SPEED * (1 + move); }

    /** 기본 공격 간격 (공격 속도 옵션) */
    float attackCd() { return attack.cd / (1 + aspd); }

    boolean bossScene() { return "dungeon".equals(scene) && place != null && place.boss; }

    /** 무기 계열별 기본 공격 (파티원) */
    SkillFx.Attack attackFor(String wt) {
        SkillFx.Attack a = wt == null ? null : attacks.get(wt);
        if (a != null) return a;
        SkillFx.Attack d = SkillFx.Attack.sword();
        if ("staff".equals(wt)) { d.kind = "ranged"; d.proj = "magic"; d.range = 38; d.cd = 0.95f; d.mult = 1.25f; d.speed = 120; d.knock = false; }
        else if ("gun".equals(wt)) { d.kind = "ranged"; d.proj = "bullet"; d.range = 52; d.cd = 0.6f; d.mult = 0.8f; d.speed = 280; d.knock = false; }
        else if ("bow".equals(wt)) { d.kind = "ranged"; d.proj = "arrow"; d.range = 66; d.cd = 0.85f; d.mult = 1.13f; d.speed = 170; d.knock = false; }
        return d;
    }

    Slime nearestSlime() {
        Slime best = null;
        float bd = Float.MAX_VALUE;
        for (Slime s : slimes) {
            if (s.dead || !s.entered) continue;
            float d = Math.abs(s.x - hero.x);
            if (d < bd) { bd = d; best = s; }
        }
        return best;
    }

    /** 기본 공격 시작 (공격 속도에 맞춰 동작도 빨라진다) */
    private void startAttack(Slime target) {
        setState("attack");
        hero.hitDone = false;
        hero.atkCd = attackCd();
        hero.atkDur = Math.min(0.36f, hero.atkCd * 0.9f);
        hero.shotTarget = target;
    }

    /** 원거리 기본 공격 한 발 (밀쳐내기 없음). boss = 보스에게 (피해는 전투 시간표가 정한다) */
    private void fireShot(Slime target, boolean boss) {
        Hero h = hero;
        // 총구 · 화살촉에서. 적이 그보다 가까이 붙어 있으면 적 앞에서
        float gap = !boss && target != null ? Math.abs(target.x - h.x) : Float.MAX_VALUE;
        float hx = h.x + h.face * Math.max(3, Math.min(SkillFx.shotFwd(attack.proj), gap));
        float hy = h.y + SkillFx.shotUp(attack.proj);
        float tx;
        float ty;
        if (boss && place != null) { Pose b = bossNow(place); tx = place.bossX + b.dx - 8; ty = 10 + b.dy; }
        else if (target != null) { tx = target.x; ty = target.y + 5 * target.size; }
        else { tx = hx + h.face * attack.range; ty = hy; }
        SkillFx.Shot s = SkillFx.makeShot(attack, hx, hy, h.face, tx, ty, projColor(attack.proj), shotGlow);
        s.roll = boss ? null : rollHeroDamage(attack.mult);
        s.boss = boss;
        s.fire = h.fireT > 0;
        shots.add(s);
        if ("bullet".equals(attack.proj)) addHitFx("muzzle", hx, hy, 0xfffff3a8, 0.08f);
    }

    void addHitFx(String kind, float x, float y, int color, float life) {
        SkillFx.HitFx e = new SkillFx.HitFx();
        e.kind = kind;
        e.x = x;
        e.y = y;
        e.color = color;
        e.life = life;
        hitFx.add(e);
        if (hitFx.size() > 40) hitFx.remove(0);
    }

    /** 적 x 목록 (가까운 순). 보스전이면 보스 앞 */
    float[] targetsNear(float x, float range) {
        if (bossScene()) return place.dead ? new float[0] : new float[]{bossNowX(place) - 6};
        List<Slime> in = new ArrayList<>();
        for (Slime s : slimes) if (!s.dead && s.entered && Math.abs(s.x - x) <= range) in.add(s);
        java.util.Collections.sort(in, (a, b) -> Float.compare(Math.abs(a.x - x), Math.abs(b.x - x)));
        float[] out = new float[in.size()];
        for (int i = 0; i < out.length; i++) out[i] = in.get(i).x;
        return out;
    }

    /* ── 스킬이 닿는 세계 (SkillFx.World): 필드는 몬스터, 보스전은 보스(피해 숫자는 전투 시간표가 정한다) ── */

    static float mobHalf(Slime s) { return 3 + s.size * 4; }

    static SkillFx.Foe mobView(Slime s) { return new SkillFx.Foe(s.uid, s.x, s.y, s.size, s.hp / s.maxHp, s.maxHp); }

    Slime liveMob(int id) {
        for (Slime s : slimes) if (s.uid == id && !s.dead && s.entered) return s;
        return null;
    }

    /** 왕은 효과가 짧게, 보스는 아주 짧게 */
    static float statusK(Slime s) { return "boss".equals(s.kind) ? 0.3f : "king".equals(s.kind) ? 0.6f : 1; }

    static float moveK(Slime s) { return "boss".equals(s.kind) ? 0.15f : "king".equals(s.kind) ? 0.5f : 1; }

    /** 스킬 한 번 맞기: 피해(치명 · 처형) → 효과 */
    void skillHit(Slime s, float m, SkillFx.Fx fx, List<SkillFx.St> E) {
        float[] roll = rollHeroDamage(m);
        boolean crit = false;
        SkillFx.St ex = null;
        SkillFx.St origin = null;
        for (SkillFx.St e : E) {
            if ("crit".equals(e.k)) crit = true;
            if (ex == null && "exec".equals(e.k)) ex = e;
            if (origin == null && !Float.isNaN(e.x) && !Float.isInfinite(e.x)) origin = e;
        }
        if (crit && roll[1] == 0) roll = new float[]{roll[0] * critMult, 1};
        if (ex != null && !"boss".equals(s.kind) && !"metal".equals(s.kind) && s.hp / s.maxHp <= ex.v) {
            // 처형: 체력이 적게 남은 적은 한 번에
            roll = new float[]{s.hp + s.def * 0.5f + 1, 1};
            addLabel(Lang.t("처형!"), s.x, s.y + 14 * s.size + 6, fx.c, 0.9f, 0.8f);
        }
        float ox = origin != null ? origin.x : fx.ox;
        int d = (int) Math.signum(s.x - ox);
        damageSlime(s, roll, d != 0 ? d : fx.dir, false, fx.c);
        if (!s.dead && !E.isEmpty()) applyEffects(s, E, fx, ox);
    }

    /** 상태 이상 걸기 (왕 · 보스는 짧게, 보스는 일부를 기절로 바꾼다) */
    private void applyEffects(Slime s, List<SkillFx.St> E, SkillFx.Fx fx, float ox) {
        SkillFx.Status st = s.st;
        float k = statusK(s);
        boolean isBoss = "boss".equals(s.kind);
        for (SkillFx.St e : E) {
            float t = e.t * k;
            switch (e.k) {
                case "slow": st.slowV = st.slow > 0 ? Math.max(st.slowV, e.v) : e.v; st.slow = Math.max(st.slow, t); break;
                case "stun": st.stun = Math.max(st.stun, t); break;
                case "root":
                    if (isBoss) { st.slow = Math.max(st.slow, t); st.slowV = Math.max(st.slowV, 0.5f); }
                    else { st.root = Math.max(st.root, t); st.rootLook = e.look.isEmpty() ? "vine" : e.look; }
                    break;
                case "freeze":
                    if (isBoss) st.stun = Math.max(st.stun, 0.5f);
                    else { st.freeze = Math.max(st.freeze, t); st.freezeM = Math.max(st.freezeM, e.m); }
                    break;
                case "burn":
                    st.burn = Math.max(st.burn, e.t); // 지속 피해 시간은 줄이지 않는다
                    st.burnM = Math.max(st.burnM, e.m);
                    if (e.v > 0) st.burnSpread = Math.max(st.burnSpread, e.v);
                    break;
                case "bleed": st.bleed = Math.max(st.bleed, e.t); st.bleedM = Math.max(st.bleedM, e.m); break;
                case "poison":
                    st.poison = Math.max(st.poison, e.t);
                    st.poisonM = Math.max(st.poisonM, e.m);
                    st.poisonN = Math.min(e.v > 0 ? (int) e.v : 5, st.poisonN + 1);
                    break;
                case "fear":
                    if (isBoss) st.stun = Math.max(st.stun, 0.4f);
                    else { st.fear = Math.max(st.fear, t); st.fearX = ox; }
                    break;
                case "vuln": st.vulnV = st.vuln > 0 ? Math.max(st.vulnV, e.v) : e.v; st.vuln = Math.max(st.vuln, e.t); break;
                case "frog":
                    if (isBoss) st.stun = Math.max(st.stun, 0.4f);
                    else { st.frog = Math.max(st.frog, t); s.aimT = 0; burst(s.x, s.y + 5, 0xffd8c8ff, 8, 40, 50, 0.4f, 1); }
                    break;
                case "lift":
                    if (isBoss) st.stun = Math.max(st.stun, 0.4f);
                    else { st.lift = Math.max(st.lift, e.t); st.liftM = Math.max(st.liftM, e.m); s.aimT = 0; }
                    break;
                case "link": st.link = Math.max(st.link, e.t); st.linkV = e.v; st.linkG = e.x; break;
                case "mark": st.mark = Math.max(st.mark, e.t); st.markM = Math.max(st.markM, e.m); break;
                case "push": {
                    if (isBoss || s.cast != null) break;
                    int d = (int) Math.signum(s.x - (!Float.isNaN(e.x) ? e.x : ox));
                    if (d == 0) d = fx.dir;
                    boolean big = s.size > 1;
                    s.vx = d * e.v * (big ? 0.5f : 1);
                    if (!(st.lift > 0) && !"fly".equals(s.move)) { s.vy = Math.max(s.vy, big ? 30 : 50); s.onGround = false; }
                    s.stagger = Math.max(s.stagger, 0.3f);
                    break;
                }
                case "up":
                    if (isBoss || s.cast != null || st.lift > 0) break;
                    s.vy = e.v * (s.size > 1 ? 0.55f : 1);
                    s.onGround = false;
                    s.stagger = Math.max(s.stagger, 0.35f);
                    break;
                default:
                    break;
            }
        }
        if (st.stun > 0 || st.freeze > 0) s.aimT = 0;
    }

    /** 지속 피해 한 번 (나눠 주지 않는다) */
    private void dot(Slime s, float m, int color) {
        damageSlime(s, new float[]{atk * m + s.def * 0.5f, 0}, 0, false, color, false);
    }

    /** 상태 이상 진행: 시간 줄이기 · 지속 피해(0.5초마다) · 얼음 깨짐 · 부양 끝 내리꽂기 · 들불 번짐 */
    private void stepStatus(Slime s, float dt) {
        SkillFx.Status st = s.st;
        boolean wasFrozen = st.freeze > 0;
        boolean wasLifted = st.lift > 0;
        if (st.slow > 0) st.slow = Math.max(0, st.slow - dt);
        if (st.stun > 0) st.stun = Math.max(0, st.stun - dt);
        if (st.root > 0) st.root = Math.max(0, st.root - dt);
        if (st.freeze > 0) st.freeze = Math.max(0, st.freeze - dt);
        if (st.fear > 0) st.fear = Math.max(0, st.fear - dt);
        if (st.vuln > 0) st.vuln = Math.max(0, st.vuln - dt);
        if (st.frog > 0) st.frog = Math.max(0, st.frog - dt);
        if (st.lift > 0) st.lift = Math.max(0, st.lift - dt);
        if (st.link > 0) st.link = Math.max(0, st.link - dt);
        if (st.mark > 0) st.mark = Math.max(0, st.mark - dt);
        if (wasFrozen && st.freeze <= 0 && st.freezeM > 0) {
            // 얼음이 깨지며 추가 피해
            float m = st.freezeM;
            st.freezeM = 0;
            burst(s.x, s.y + 5 * s.size, 0xffbfe8ff, 12, 60, 70, 0.45f, 1);
            damageSlime(s, new float[]{atk * m + s.def * 0.5f, 0}, 0, false, 0xffbfe8ff);
            if (s.dead) return;
        }
        if (wasLifted && st.lift <= 0) {
            // 공중에 띄웠다가 내리꽂는다
            float m = st.liftM;
            st.liftM = 0;
            s.vy = "fly".equals(s.move) ? 0 : -260;
            shake = Math.max(shake, 2);
            addHitFx("magic", s.x, s.y, 0xffbfe8ff, 0.3f);
            if (m > 0) damageSlime(s, new float[]{atk * m + s.def * 0.5f, 0}, 0, false, 0xffbfe8ff);
            if (s.dead) return;
        }
        if (st.burn > 0) {
            st.burn = Math.max(0, st.burn - dt);
            st.burnTick += dt;
            if (st.burnTick >= 0.5f) {
                st.burnTick -= 0.5f;
                dot(s, st.burnM, 0xffff9f43);
                if (s.dead) return;
            }
            if (st.burn <= 0) { st.burnTick = 0; st.burnSpread = 0; }
        }
        if (st.bleed > 0) {
            st.bleed = Math.max(0, st.bleed - dt);
            st.bleedTick += dt;
            if (st.bleedTick >= 0.5f) {
                st.bleedTick -= 0.5f;
                dot(s, st.bleedM, 0xffff4d6d);
                if (s.dead) return;
            }
            if (st.bleed <= 0) st.bleedTick = 0;
        }
        if (st.poison > 0) {
            st.poison = Math.max(0, st.poison - dt);
            st.poisonTick += dt;
            if (st.poisonTick >= 0.5f) {
                st.poisonTick -= 0.5f;
                dot(s, st.poisonM * st.poisonN, 0xff9be15d);
                if (s.dead) return;
            }
            if (st.poison <= 0) { st.poisonTick = 0; st.poisonN = 0; }
        }
        // 들불: 불붙은 적에게서 가까운 적에게 옮겨 붙는다
        if (st.burn > 0 && st.burnSpread > 0) {
            st.spreadT += dt;
            if (st.spreadT >= 0.6f) {
                st.spreadT = 0;
                Slime o = null;
                float bd = Float.MAX_VALUE;
                for (Slime m : slimes) {
                    if (m == s || m.dead || !m.entered || m.st.burn > 0 || Math.abs(m.x - s.x) > 14) continue;
                    float d = Math.abs(m.x - s.x);
                    if (d < bd) { bd = d; o = m; }
                }
                if (o != null) {
                    st.burnSpread -= 1;
                    o.st.burn = 2.5f;
                    o.st.burnM = st.burnM;
                    o.st.burnSpread = st.burnSpread;
                    addHitFx("magic", o.x, o.y + 5, 0xffff9f43, 0.3f);
                }
            }
        }
    }

    final SkillFx.World fieldWorld = new SkillFx.World() {
        @Override
        public List<SkillFx.Foe> foes(float x, float range) {
            ArrayList<Slime> in = new ArrayList<>();
            for (Slime s : slimes) if (!s.dead && s.entered && Math.abs(s.x - x) <= range + 2 * s.size) in.add(s);
            java.util.Collections.sort(in, (a, b) -> Float.compare(Math.abs(a.x - x), Math.abs(b.x - x)));
            ArrayList<SkillFx.Foe> out = new ArrayList<>(in.size());
            for (Slime s : in) out.add(mobView(s));
            return out;
        }

        @Override
        public SkillFx.Foe foe(int id) {
            Slime s = liveMob(id);
            return s != null ? mobView(s) : null;
        }

        @Override
        public void hit(float x0, float x1, float m, SkillFx.Fx fx, List<SkillFx.St> E) {
            for (Slime s : new ArrayList<>(slimes)) {
                if (s.dead || !s.entered) continue;
                float half = mobHalf(s);
                if (s.x + half < x0 || s.x - half > x1) continue;
                skillHit(s, m, fx, E);
            }
        }

        @Override
        public void hitOne(int id, float m, SkillFx.Fx fx, List<SkillFx.St> E) {
            Slime s = liveMob(id);
            if (s != null) skillHit(s, m, fx, E);
        }

        /** 끌어당기기 (speed < 0 이면 밀어내기) */
        @Override
        public void pull(float x0, float x1, float cx, float speed, float dt) {
            for (Slime s : slimes) {
                if (s.dead || !s.entered || s.x < x0 || s.x > x1 || s.cast != null) continue;
                float d = cx - s.x;
                float step = Math.abs(speed) * dt * moveK(s);
                if (speed > 0) s.x += Math.signum(d) * Math.min(Math.abs(d), step);
                else { float sg = Math.signum(d); s.x += -(sg != 0 ? sg : 1) * step; }
            }
        }

        /** 함께 밀고 가기 (방패 돌진 · 굴러가는 포탄 · 회오리) */
        @Override
        public void move(float x0, float x1, float dx) {
            float[] b = Field.this.bounds();
            for (Slime s : slimes) {
                if (s.dead || !s.entered || s.x < x0 || s.x > x1 || "boss".equals(s.kind)) continue;
                s.x = clamp(s.x + dx * moveK(s), b[0], b[1]);
            }
        }

        @Override
        public void wall(float x0, float x1) { walls.add(new float[]{x0, x1}); }

        @Override
        public void taunt(float x) { tauntX = x; tauntT = time; }

        @Override
        public void heal(float frac) { healHero(maxHp * frac); }

        @Override
        public void buff(String kind, float dur) { if ("fire".equals(kind)) hero.fireT = dur; }

        @Override
        public void shake(float n) {
            Field.this.shake = Math.max(Field.this.shake, n);
            if (n >= 4) hitStop(0.07f, false); // 3차 · 상위 전설 스킬의 마지막 한 방
        }

        @Override
        public float[] bounds() { return Field.this.bounds(); }

        @Override
        public void burst(float x, float y, int color, int n) { Field.this.burst(x, y, color, n, 60, 80, 0.5f, 1); }
    };

    /** 보스전의 보스 (피해 · 효과는 보여 주기만: 숫자는 전투 시간표) */
    SkillFx.Foe bossFoe() {
        Place p = place;
        if (p == null || !p.boss || p.dead) return null;
        Pose b = bossNow(p);
        return new SkillFx.Foe(-1, p.bossX + b.dx - 6, 8 + b.dy, 3, p.hp > 0 ? p.left / p.hp : 0, p.hp);
    }

    private void bossTouch(SkillFx.Fx fx, float x) {
        Place p = place;
        p.hurt = 0.12f;
        Pose b = bossNow(p);
        float bx = p.bossX + b.dx;
        burst(clamp(x, bx - 14, bx + 2), 14 + b.dy, fx.c, 4, 45, 60, 0.35f, 1);
        showBossNum(fx);
    }

    final SkillFx.World bossWorld = new SkillFx.World() {
        @Override
        public List<SkillFx.Foe> foes(float x, float r) {
            ArrayList<SkillFx.Foe> l = new ArrayList<>(1);
            SkillFx.Foe b = bossFoe();
            if (b != null) l.add(b);
            return l;
        }

        @Override
        public SkillFx.Foe foe(int id) { return id == -1 ? bossFoe() : null; }

        @Override
        public void hit(float x0, float x1, float m, SkillFx.Fx fx, List<SkillFx.St> E) {
            SkillFx.Foe b = bossFoe();
            if (b == null || x1 < b.x - 12 || x0 > b.x + 12) return;
            bossTouch(fx, (x0 + x1) / 2);
        }

        @Override
        public void hitOne(int id, float m, SkillFx.Fx fx, List<SkillFx.St> E) {
            SkillFx.Foe b = id == -1 ? bossFoe() : null;
            if (b != null) bossTouch(fx, b.x);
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
        public void shake(float n) { Field.this.shake = Math.max(Field.this.shake, Math.min(n, 3)); }

        @Override
        public float[] bounds() { return Field.this.bounds(); }

        @Override
        public void burst(float x, float y, int color, int n) { Field.this.burst(x, y, color, n, 60, 80, 0.5f, 1); }
    };

    /** 보스전 스킬 피해 숫자: 처음 맞힐 때 (안 맞히면 1.5초 뒤) */
    void showBossNum(SkillFx.Fx fx) {
        if (fx.bossText == null || fx.bossNumShown) return;
        fx.bossNumShown = true;
        addText(fx.bossText, fx.bossNumX, fx.bossNumY, fx.bossNumColor, Math.round(fx.bossNumScale), 8, 1.3f, fx.bossNumDelay);
    }

    /** 스킬이 움직인 시전한 쪽(용사 · 파티원)을 그 자리에 놓는다 */
    private void applyMotion(SkillFx.Fx f) {
        SkillFx.Mv mv = f.mv;
        if (mv == null) return;
        Mover o = f.owner instanceof Mover ? (Mover) f.owner : hero;
        // 같은 프레임에 둘이면 움직이는 쪽이 이긴다 (제자리 동작은 양보)
        if (o.mvFrame == frame && mv.hold && !o.mvHold) return;
        float[] b = bounds();
        o.mvFrame = frame;
        o.mvLock = 0.08f;
        o.mvHold = mv.hold;
        o.x = clamp(mv.x, b[0] - 4, b[1] + 4);
        o.mvY = Math.max(0, mv.y);
        o.fxPose = mv.pose;
        o.fxAlpha = mv.a;
        o.fxFace = mv.face;
        if (o == hero) {
            hero.y = o.mvY;
            hero.vx = 0;
            hero.vy = 0;
        }
    }

    /** 스킬 하나 시전 (필드 · 요일 던전) */
    private void castAuto(SkillFx.Auto a, float[] near, boolean echoCast) {
        Hero h = hero;
        int dir = (int) Math.signum(near[0] - h.x);
        if (dir == 0) dir = h.face;
        h.face = dir;
        h.castT = 0.35f;
        h.castColor = a.color;
        SkillFx.Fx f = SkillFx.castFx(a, h.x, dir, near[0], near, h.y + 11, false);
        f.owner = h;
        skillFx.add(f);
        addLabel(echoCast ? a.name + " ×2" : a.name, h.x, h.y + 36, a.color, 1.3f, 0.9f, 5, true);
        sparkle(h.x, 6, a.color, 6);
        if (!echoCast && rnd.nextFloat() < multicast) {
            Echo e = new Echo();
            e.a = a;
            e.at = time + 0.35f;
            echo.add(e);
        }
    }

    static String sigOf(List<SkillFx.Auto> list) {
        StringBuilder sb = new StringBuilder();
        for (SkillFx.Auto a : list) {
            if (sb.length() > 0) sb.append('|');
            sb.append(a.job).append(':').append(a.cd);
        }
        return sb.toString();
    }

    /** 스킬 묶음이 바뀌면(전직 · 장비) 시전 시각을 처음부터 */
    void resetAutos() {
        autoSig = sigOf(autos);
        hero.autoT = new float[autos.size()];
        for (int i = 0; i < autos.size(); i++) hero.autoT[i] = AUTO_FIRST[i % AUTO_FIRST.length];
    }

    /** 필드 · 요일 던전: 스킬마다 재사용 대기시간이 지나고 닿는 거리 안에 적이 있으면 저절로 시전 */
    private void autoLogic(float dt) {
        Hero h = hero;
        if (autos.isEmpty() || "faint".equals(h.state) || "sleep".equals(h.state) || seq != null) return;
        if (!"field".equals(scene) && !("dungeon".equals(scene) && place != null && !place.boss)) return;
        if (h.autoT == null || h.autoT.length != autos.size()) resetAutos();
        // 돌진 · 도약하는 중에는 다른 돌진 · 도약 스킬을 잠깐 미룬다 (몸은 하나)
        boolean moving = h.mvLock > 0 && !h.mvHold;
        for (int i = 0; i < autos.size(); i++) {
            SkillFx.Auto a = autos.get(i);
            h.autoT[i] -= dt;
            if (h.autoT[i] > 0) continue;
            if (moving && !a.still()) { h.autoT[i] = 0.1f; continue; }
            float[] near = targetsNear(h.x, a.reach);
            if (near.length == 0) { h.autoT[i] = 0; continue; }
            castAuto(a, near, false);
            h.autoT[i] = a.cd;
        }
        for (Echo e : new ArrayList<>(echo)) {
            if (e.done || time < e.at) continue;
            if (h.mvLock > 0 && !h.mvHold && !e.a.still()) { e.at = time + 0.1f; continue; }
            e.done = true;
            float[] near = targetsNear(h.x, e.a.reach);
            if (near.length > 0) castAuto(e.a, near, true);
        }
        Iterator<Echo> it = echo.iterator();
        while (it.hasNext()) if (it.next().done) it.remove();
    }

    /** 스킬 이펙트 · 투사체 진행 (스킬 피해는 정해진 때에, 투사체는 맞으면 피해) */
    private void updateSkillFx(float dt) {
        SkillFx.World w = bossScene() ? bossWorld : fieldWorld;
        frame++;
        walls.clear();
        for (SkillFx.Fx f : new ArrayList<>(skillFx)) {
            boolean alive;
            try {
                Mover o = f.owner instanceof Mover ? (Mover) f.owner : hero;
                alive = !f.broken && SkillFx.stepFx(f, dt, w, o.x);
                applyMotion(f);
            } catch (RuntimeException err) {
                // 스킬 하나가 잘못돼도 필드는 계속 움직인다
                android.util.Log.e("Field", "skill " + f.mech, err);
                alive = false;
            }
            if (f.bossText != null && !f.bossNumShown && f.t > 1.5f) showBossNum(f);
            if (!alive) skillFx.remove(f);
        }
        hero.fireT = Math.max(0, hero.fireT - dt);
        for (SkillFx.Shot sh : shots) {
            if (!SkillFx.stepShot(sh, dt)) { sh.dead = true; continue; }
            if (sh.boss) {
                Place p = place;
                if (p == null || !p.boss) { sh.dead = true; continue; }
                if (!p.dead && sh.x >= bossNowX(p) - 10) {
                    sh.dead = true;
                    p.hurt = 0.1f;
                    addHitFx(sh.kind, sh.x, sh.y, sh.glow != 0 ? sh.glow : sh.color, 0.25f);
                }
                continue;
            }
            for (Slime m : slimes) {
                if (m.dead || !m.entered) continue;
                if (Math.abs(m.x - sh.x) <= 2 + m.size * 4 && Math.abs(m.y + 5 * m.size - sh.y) <= 7 * m.size) {
                    if (sh.roll == null) sh.roll = rollHeroDamage(attack.mult);
                    damageSlime(m, sh.roll, sh.dir, false, 0);
                    sh.dead = true;
                    addHitFx(sh.kind, sh.x, sh.y, sh.glow != 0 ? sh.glow : sh.color, 0.25f);
                    if (sh.fire) fireShotBlast(sh, m);
                    break;
                }
            }
        }
        Iterator<SkillFx.Shot> si = shots.iterator();
        while (si.hasNext()) if (si.next().dead) si.remove();
        Iterator<SkillFx.HitFx> hi = hitFx.iterator();
        while (hi.hasNext()) {
            SkillFx.HitFx e = hi.next();
            e.t += dt;
            if (e.t >= e.life) hi.remove();
        }
    }

    /** 과열 화염탄: 불붙은 탄이 맞은 자리에서 터진다 (주변 적에게 작은 피해 + 화상) */
    private void fireShotBlast(SkillFx.Shot sh, Slime hit) {
        addHitFx("magic", sh.x, sh.y, 0xffff7a3d, 0.3f);
        burst(sh.x, sh.y, 0xffff9f43, 6, 40, 40, 0.3f, 1);
        for (int i = 0; i < slimes.size(); i++) {
            Slime m = slimes.get(i);
            if (m.dead || !m.entered || Math.abs(m.x - sh.x) > 7 + m.size * 3) continue;
            if (m != hit) damageSlime(m, new float[]{sh.roll[0] * 0.5f, 0}, sh.dir, false, 0xffff9f43);
            if (!m.dead) { m.st.burn = Math.max(m.st.burn, 2); m.st.burnM = Math.max(m.st.burnM, 0.04f); }
        }
    }

    void clearFx() {
        walls.clear();
        tauntT = -99;
        skillFx.clear();
        shots.clear();
        hitFx.clear();
        echo.clear();
        mobShots.clear();
        hazards.clear();
    }

    private void updateSlimes(float dt) {
        float[] b = bounds();
        Hero h = hero;
        boolean active = "field".equals(scene) && seq == null && !"faint".equals(h.state);
        // 미끼(눈사람): 가까운 몬스터는 용사 대신 미끼에게로
        boolean taunt = time - tauntT < 0.2f;
        // 번호로 돈다: 상태 이상 피해로 목록이 바뀌어도 (battle.js 의 for…of 와 같게) 끝까지
        for (int i = 0; i < slimes.size(); i++) {
            Slime s = slimes.get(i);
            s.t += dt;
            s.flash = Math.max(0, s.flash - dt);
            s.stagger = Math.max(0, s.stagger - dt);
            s.hitT = Math.max(0, s.hitT - dt);
            if (s.dead) { s.deadT += dt; continue; }
            lagStep(s, dt);
            if (s.drop) { dropBoss(s, dt); continue; }
            if ("boss".equals(s.kind)) {
                // 보스 격분: 체력이 30% 아래로 내려가면 한 번 알리고, 그 뒤로 김을 뿜는다
                if (s.hp / s.maxHp > RAGE) s.rage = false;
                else {
                    if (!s.rage) { s.rage = true; s.steamT = 0; rageStart(s.x, s.y + 20); }
                    s.steamT -= dt;
                    if (s.steamT <= 0) { s.steamT = 0.28f; steam(s.x, s.y + 20); }
                }
            }
            SkillFx.Status st = s.st;
            stepStatus(s, dt);
            if (s.dead) continue;
            float prevX = s.x;
            // 기절 · 얼음 · 부양: 아무것도 못 한다. 개구리: 폴짝폴짝. 공포: 도망. 속박: 제자리 (쏘기는 한다)
            boolean held = st.stun > 0 || st.freeze > 0 || st.lift > 0;
            boolean frog = st.frog > 0;
            if (st.lift > 0) liftPhysics(s, dt);
            else if ("fly".equals(s.move) && !frog) flyPhysics(s, dt);
            else groundPhysics(s, dt);
            // 큰 몬스터(왕 · 보스)는 몸이 화면 밖으로 나가지 않게 안쪽으로
            float pad = (s.size - 1) * 10;
            if (s.entered) s.x = clamp(s.x, b[0] - 2 + pad, b[1] + 2 - pad);
            else if (s.x > b[0] + pad && s.x < b[1] - pad) s.entered = true;

            if (frog) frogHop(s, dt);
            else if (!held) {
                // 보스: 스킬을 쓰는 동안은 그 자리에서 (돌진은 스킬이 움직인다)
                boolean busy = "boss".equals(s.kind) && bossLogic(s, dt, active);
                if (!busy) {
                    int dir = (int) Math.signum(h.x - s.x);
                    if (dir == 0) dir = 1;
                    if (!s.entered) dir = s.x < (b[0] + b[1]) / 2 ? 1 : -1; // 들어오는 중엔 무조건 안쪽으로
                    else if ("metal".equals(s.kind)) dir = -dir; // 메탈은 도망
                    else if (st.fear > 0) { int d = (int) Math.signum(s.x - st.fearX); dir = d != 0 ? d : -dir; } // 공포: 포효한 쪽에서 멀리
                    else if (taunt && Math.abs(tauntX - s.x) < 90) { int d = (int) Math.signum(tauntX - s.x); if (d != 0) dir = d; }
                    else if ("faint".equals(h.state)) dir = Math.sin(s.t * 0.9f + s.phase) > 0 ? 1 : -1; // 기절하면 신나서 이리저리
                    // 원거리 몬스터: 사거리 안이면 멈춰 서서 쏜다 (겁먹으면 쏘지 않는다)
                    boolean scared = st.fear > 0;
                    boolean inRange = "ranged".equals(s.role) && s.entered && !"faint".equals(h.state) && !scared && Math.abs(h.x - s.x) <= s.range;
                    if ("ranged".equals(s.role)) rangedLogic(s, dt, inRange && active);
                    float speedK = st.root > 0 ? 0 : st.slow > 0 ? Math.max(0.15f, 1 - st.slowV) : 1;
                    moveMob(s, dt, dir, inRange || s.aimT > 0, speedK);
                }
            }
            // 스킬 벽: 넘어오지 못한다
            if (!walls.isEmpty() && !"boss".equals(s.kind)) wallBlock(s, prevX);

            boolean calm = held || frog || st.fear > 0;
            if (active && !calm && h.invuln <= 0 && !heroDodging() && s.entered
                    && Math.abs(s.x - h.x) < 5 + s.size * 6 && Math.abs(s.y - h.y) < 9 * s.size) {
                hitHero(s);
            }
        }
        Iterator<Slime> it = slimes.iterator();
        while (it.hasNext()) { Slime s = it.next(); if (s.dead && s.deadT > DEATH_T) it.remove(); }
        if (!summonQ.isEmpty()) {
            slimes.addAll(summonQ);
            summonQ.clear();
        }
    }

    /** 부양: 공중에 둥실 떠 있다 (끝나면 내리꽂힌다) */
    private void liftPhysics(Slime s, float dt) {
        s.y += (16 - s.y) * Math.min(1, dt * 5);
        s.vy = 0;
        s.x += s.vx * dt;
        s.vx *= (float) Math.exp(-6 * dt);
        s.onGround = false;
    }

    /** 개구리: 아무 데로나 폴짝 */
    private void frogHop(Slime s, float dt) {
        SkillFx.Status st = s.st;
        st.frogT -= dt;
        if (s.onGround && st.frogT <= 0) {
            s.vx = rand(-28, 28);
            s.vy = rand(70, 100);
            s.onGround = false;
            st.frogT = rand(0.5f, 1.0f);
        }
    }

    /** 스킬 벽: 지난 프레임에 있던 쪽으로 되돌린다 */
    private void wallBlock(Slime s, float prevX) {
        float half = mobHalf(s);
        for (float[] w : walls) {
            float mid = (w[0] + w[1]) / 2;
            if (prevX <= mid && s.x + half > w[0]) { s.x = Math.min(s.x, w[0] - half); s.vx = Math.min(0, s.vx); }
            else if (prevX > mid && s.x - half < w[1]) { s.x = Math.max(s.x, w[1] + half); s.vx = Math.max(0, s.vx); }
        }
    }

    /** 땅에 붙어 사는 몬스터 (통통 · 걷기): 중력 · 착지 · 미끄럼 */
    private void groundPhysics(Slime s, float dt) {
        s.vy -= GRAVITY * dt;
        s.y += s.vy * dt;
        s.x += s.vx * dt;
        if (s.y <= 0) {
            if (!s.onGround) {
                s.onGround = true;
                s.squash = 0.12f;
                if (s.size > 1) { shake = Math.max(shake, 2); dust(s.x, 6); }
            }
            s.y = 0;
            s.vy = 0;
            s.vx *= (float) Math.exp(-12 * dt);
        } else {
            s.onGround = false;
        }
        s.squash = Math.max(0, s.squash - dt);
        s.stretch = Math.max(0, s.stretch - dt);
    }

    /** 나는 몬스터: 정해진 높이에서 둥실둥실, 밀치면 밀렸다가 돌아온다 */
    private void flyPhysics(Slime s, float dt) {
        s.x += s.vx * dt;
        s.vx *= (float) Math.exp(-5 * dt);
        if (s.vy != 0) {
            s.y += s.vy * dt;
            s.vy *= (float) Math.exp(-6 * dt);
            if (Math.abs(s.vy) < 4) s.vy = 0;
        }
        float target = s.alt + (float) Math.sin(s.t * 4 + s.phase) * 1.5f;
        s.y += (target - s.y) * Math.min(1, dt * 5);
        s.onGround = false;
    }

    /** 움직이기: 통통 체형은 뛰어서, 걷기 · 날기는 일정한 빠르기로. hold = 그 자리에서 (쏘는 중), speedK = 느려짐 (0 = 속박) */
    private void moveMob(Slime s, float dt, int dir, boolean hold, float speedK) {
        boolean isBoss = "boss".equals(s.kind);
        boolean big = "king".equals(s.kind) || isBoss;
        if ("hop".equals(s.move)) {
            s.hopT -= dt;
            // 밀쳐진 직후에만 잠깐 멈춘다 (원거리 공격은 밀쳐내지 못해 계속 다가온다)
            if (s.onGround && s.hopT <= 0 && s.stagger <= 0) {
                s.face = dir;
                if (hold || speedK <= 0) { s.hopT = rand(0.4f, 0.8f); return; }
                s.vx = dir * rand(28, 46) * s.speed * (big ? 0.75f : 1) * speedK;
                s.vy = rand(95, 130) * (big ? 0.9f : 1);
                s.onGround = false;
                s.stretch = 0.15f;
                s.hopT = big ? rand(1.6f, 2.4f) : rand(0.8f, 1.5f);
            }
            return;
        }
        s.walking = false;
        if (s.stagger > 0 || ("walk".equals(s.move) && !s.onGround)) return;
        s.face = dir;
        if (hold || speedK <= 0) return;
        float sp = ("fly".equals(s.move) ? FLY_SPEED : WALK_SPEED) * s.speed * (isBoss ? 0.6f : big ? 0.75f : 1) * speedK;
        s.x += dir * sp * dt;
        s.walking = true;
    }

    /** 원거리 몬스터: 쏠 때가 되면 잠깐 힘을 모았다가(공격 그림) 투사체를 쏜다 */
    private void rangedLogic(Slime s, float dt, boolean canShoot) {
        if (s.aimT > 0) {
            s.aimT -= dt;
            if (s.aimT <= 0) {
                s.aimT = 0;
                if (canShoot) fireMobShot(s);
            }
            return;
        }
        if (!canShoot || !("fly".equals(s.move) || s.onGround)) return;
        s.shotT -= dt;
        if (s.shotT <= 0) {
            s.aimT = AIM_TIME;
            s.shotT = s.shotCd * rand(0.85f, 1.15f);
            int d = (int) Math.signum(hero.x - s.x);
            if (d != 0) s.face = d;
        }
    }

    /** 몬스터 손 · 입 위치 (투사체가 나가는 곳) */
    static float[] mobMouth(Slime s) {
        return new float[]{s.x + s.face * 5 * s.size, s.y + Math.round(s.archH * 0.55f) * s.size};
    }

    private void fireMobShot(Slime s) {
        Hero h = hero;
        ProjDef pd = stage != null ? stage.projs.get(s.proj) : null;
        if (pd == null) pd = new ProjDef();
        float[] m = mobMouth(s);
        float tx = h.x;
        float ty = h.y + 9;
        float dist = Math.max(8, Math.abs(tx - m[0]));
        int dir = (int) Math.signum(tx - m[0]);
        if (dir == 0) dir = s.face;
        MobShot sh = new MobShot();
        if ("arc".equals(pd.motion)) {
            // 포물선: 날아가는 시간 동안 중력을 받아 용사 자리에 떨어진다
            float T = dist / pd.speed;
            sh.vx = (tx - m[0]) / T;
            sh.grav = SHOT_GRAV;
            sh.vy = (ty - m[1]) / T + 0.5f * sh.grav * T;
        } else {
            sh.vx = dir * pd.speed;
            sh.vy = (ty - m[1]) * pd.speed / dist;
        }
        sh.kind = s.proj;
        sh.x = m[0];
        sh.y = m[1];
        sh.color = s.projColor;
        sh.glow = pd.glow;
        sh.size = pd.size;
        sh.trail = pd.trail;
        sh.atk = s.atk;
        mobShots.add(sh);
        addHitFx("muzzle", m[0], m[1], s.projColor, 0.12f);
    }

    /** 몬스터 투사체: 날아가다 용사에 맞으면 피해 (밀쳐내기는 작게), 땅에 떨어지면 사라진다 */
    private void updateMobShots(float dt) {
        Hero h = hero;
        for (MobShot sh : mobShots) {
            sh.t += dt;
            sh.vy -= sh.grav * dt;
            sh.x += sh.vx * dt;
            sh.y += sh.vy * dt;
            if (sh.trail) {
                sh.trailT -= dt;
                if (sh.trailT <= 0) {
                    sh.trailT = 0.03f;
                    Part q = new Part();
                    q.x = sh.x; q.y = sh.y; q.life = 0.3f; q.color = sh.color;
                    parts.add(q);
                    trimParts();
                }
            }
            // 스킬 벽에 막힌다
            boolean walled = false;
            for (float[] w : walls) if (sh.x >= w[0] - 1 && sh.x <= w[1] + 1 && sh.y < 17) { walled = true; break; }
            if (walled) {
                sh.dead = true;
                addHitFx("mob", sh.x, sh.y, sh.color, 0.3f);
                continue;
            }
            if ("field".equals(scene) && seq == null && !"faint".equals(h.state) && !heroDodging() && Math.abs(sh.x - h.x) <= 4 && sh.y >= h.y && sh.y <= h.y + 18) {
                sh.dead = true;
                addHitFx("mob", sh.x, sh.y, sh.color, 0.3f);
                if (h.invuln <= 0) hurtHero(sh.atk, 1, sh.x - Math.signum(sh.vx) * 6, false, true, false, 0, null);
                continue;
            }
            if (sh.y <= 0) {
                sh.dead = true;
                burst(sh.x, 1, sh.color, 4, 30, 30, 0.3f, 1);
                continue;
            }
            if (sh.t > sh.life || sh.x < -10 || sh.x > W + 10) sh.dead = true;
        }
        Iterator<MobShot> it = mobShots.iterator();
        while (it.hasNext()) if (it.next().dead) it.remove();
    }

    /* ── 사냥터 단계 보스 (battle.js 와 같은 규칙) ─────────────────────────────── */

    /** 지금 단계에서 잡은 수 (앱 엔진이 24시간 방치 사냥으로 센다) */
    int stageKills() {
        return stage != null && stage.n == stageN ? stage.kills : 0;
    }

    /** 보스가 나올 때: 처치 수를 채웠고, 이 단계 보스를 아직 쓰러뜨리지 않았을 때 */
    boolean bossDue() {
        return stage != null && stage.boss != null && !stage.locked && bossDown != stageN && stageKills() >= stage.target;
    }

    /** 처치 수를 채우면 떨어질 자리를 알린 뒤 보스가 용사 반대편에 내려꽂힌다. 보스가 있는 동안 다른 몬스터는 쉰다 */
    private void stageBossLogic(float dt) {
        boss = null;
        for (Slime s : slimes) if ("boss".equals(s.kind) && !s.dead) { boss = s; break; }
        Hero h = hero;
        if (!"field".equals(scene) || seq != null || "faint".equals(h.state)) { bossCall = 0; return; }
        if (bossCall > 0) {
            bossCall -= dt;
            if (bossCall <= 0) {
                bossCall = 0;
                spawnBoss();
            }
            return;
        }
        if (boss == null && bossDue()) {
            bossCall = BOSS_CALL;
            bossX = bossLanding();
            bubble = null;
            addText("WARNING!", h.x, h.y + 36, 0xffff4d6d, 2, 3, 2.2f, 0);
            addLabel(stage.boss.name + Lang.t(" 등장!"), h.x, h.y + 30, 0xffffb0c0, 2.6f, 1.2f, 2, false);
            shake = Math.max(shake, 3);
            flash = 0.2f;
            flashColor = 0xffff4d6d;
        }
    }

    private Slime spawnBoss() {
        MonDef d = stage.boss;
        float x = Float.isNaN(bossX) ? bossLanding() : bossX;
        bossX = Float.NaN;
        Slime m = newMob(d.id, d.arch, d.move, d.h, "boss", "boss", 2, d.hp, d.atk, d.def);
        m.name = d.name;
        m.main = d.main;
        m.light = d.light;
        m.x = x;
        m.face = hero.x >= x ? 1 : -1;
        m.skills = d.skills.length > 0 ? d.skills : new BossSkill[]{new BossSkill()};
        m.skill = m.skills[0];
        m.skillN = 0;
        m.tint = m.skill.color;
        m.crown = d.crown;
        m.horns = d.horns;
        m.skillT = BOSS_FIRST;
        if ("fly".equals(m.move)) m.alt = 7;
        m.drop = true;
        m.y = H + 12;
        m.vy = -220;
        m.onGround = false;
        slimes.add(m);
        boss = m;
        return m;
    }

    /** 스킬을 쓰고 제자리에 멈춰 있는 시간: 연속 공격은 마지막 공격이 터질 때까지 */
    static float bossHold(BossSkill sk) {
        return sk.hits.length > 0 ? sk.hits[sk.hits.length - 1].at + 0.2f : BOSS_RECOVER;
    }

    /** 다음 스킬 (고유 1 → 고유 2 → 소환). 부른 몬스터가 아직 남아 있으면 소환은 건너뛴다 */
    private BossSkill nextBossSkill(Slime s) {
        BossSkill sk = s.skills[s.skillN % s.skills.length];
        if ("summon".equals(sk.kind)) {
            int left = 0;
            for (Slime m : slimes) if (m.summoned && !m.dead) left++;
            if (left >= sk.count) {
                s.skillN++;
                sk = s.skills[s.skillN % s.skills.length];
            }
        }
        s.skillN++;
        return sk;
    }

    /** 보스: 재사용 대기 → 예고(힘 모으기 · 맞을 자리 표시) → 발동 → 잠깐 멈춤. 스킬 중이면 true */
    private boolean bossLogic(Slime s, float dt, boolean active) {
        BossSkill sk = s.skill;
        if (sk == null) return false;
        BossCast c = s.cast;
        if (c != null) {
            c.t += dt;
            if ("tele".equals(c.phase)) {
                // 용사가 쓰러지거나 자리를 비우면 그만둔다
                if (!active) { s.cast = null; s.skillT = 1.5f; return false; }
                if (c.t >= sk.tele) {
                    c.phase = "act";
                    c.t = 0;
                    bossAct(s, c);
                }
                return true;
            }
            if ("charge".equals(sk.kind) && !c.done) { chargeStep(s, c, dt); return true; }
            if (c.t >= bossHold(sk)) {
                s.cast = null;
                s.skillT = sk.cd;
                return false;
            }
            return true;
        }
        if (!active || !s.entered) return false;
        s.skillT -= dt;
        if (s.skillT <= 0 && ("fly".equals(s.move) || s.onGround) && s.stagger <= 0) {
            bossTele(s);
            return true;
        }
        return false;
    }

    /** 스킬 예고: 용사 쪽을 보고 힘을 모은다. 떨어질 자리 · 소환 자리는 지금 정한다 */
    private void bossTele(Slime s) {
        Hero h = hero;
        BossSkill sk = nextBossSkill(s);
        s.skill = sk;
        float[] b = bounds();
        int dir = (int) Math.signum(h.x - s.x);
        if (dir == 0) dir = s.face != 0 ? s.face : 1;
        s.face = dir;
        s.vx = 0;
        BossCast c = new BossCast();
        c.dir = dir;
        int n = Math.max(1, sk.count);
        if ("drop".equals(sk.kind) || "bolt".equals(sk.kind) || "pool".equals(sk.kind)) {
            c.spots = new float[n];
            for (int i = 0; i < n; i++) c.spots[i] = clamp(h.x + (i - (n - 1) / 2f) * sk.spread + rand(-3, 3), b[0], b[1]);
        } else if ("summon".equals(sk.kind)) {
            c.spots = new float[n];
            for (int i = 0; i < n; i++) c.spots[i] = clamp(s.x + (i % 2 == 1 ? -1 : 1) * dir * (22 + 16 * (i / 2)), b[0], b[1]);
        }
        s.cast = c;
        // 스킬 이름은 보스 이름표(체력바 위) 보다 한 줄 위에
        addLabel(sk.name, s.x, s.y + s.archH * s.size + 14, sk.color, sk.tele + 0.8f, 1.1f, 1.5f, true);
    }

    private Hazard hazard(String kind, Slime s, BossSkill sk) {
        Hazard z = new Hazard();
        z.kind = kind;
        z.color = sk.color;
        z.atk = s.atk;
        z.mult = sk.mult;
        return z;
    }

    /** 스킬 발동 */
    private void bossAct(Slime s, BossCast c) {
        Hero h = hero;
        BossSkill sk = s.skill;
        switch (sk.kind) {
            case "nova": {
                Hazard z = hazard("nova", s, sk);
                z.x = s.x; z.y = s.y + 6; z.r = sk.radius; z.life = 0.6f;
                hazards.add(z);
                burst(s.x, s.y + 8, sk.color, 18, 90, 90, 0.6f, 1);
                shake = Math.max(shake, 4);
                if (canHurtHero(false) && Math.abs(h.x - s.x) <= sk.radius) hurtHero(s.atk, sk.mult, s.x, true, false, false, 0, null);
                break;
            }
            case "charge":
                c.from = s.x;
                c.dist = clamp(Math.abs(h.x - s.x) + 24, 40, 150);
                c.hit = false;
                break;
            case "drop":
                for (int i = 0; i < c.spots.length; i++) {
                    Hazard z = hazard("drop", s, sk);
                    z.obj = sk.obj; z.x = c.spots[i]; z.y = H + 10; z.delay = i * 0.15f; z.r = sk.radius; z.hitT = -1;
                    hazards.add(z);
                }
                break;
            case "pool":
                for (int i = 0; i < c.spots.length; i++) {
                    Hazard z = hazard("glob", s, sk);
                    z.x0 = s.x + s.face * 6; z.y0 = s.y + 14; z.tx = c.spots[i]; z.x = s.x; z.y = s.y + 14;
                    z.T = 0.55f + i * 0.08f; z.r = sk.radius; z.dur = sk.dur; z.tick = sk.tick;
                    hazards.add(z);
                }
                break;
            case "tornado": {
                Hazard z = hazard("tornado", s, sk);
                z.x = s.x + c.dir * 8; z.dir = c.dir; z.speed = sk.speed; z.w = sk.width; z.life = sk.dur; z.tick = sk.tick; z.tickT = 0;
                hazards.add(z);
                break;
            }
            case "spikes":
                for (int i = 0; i < sk.count; i++) {
                    Hazard z = hazard("spike", s, sk);
                    z.x = s.x + c.dir * (12 + i * sk.step); z.delay = i * sk.interval; z.r = sk.radius;
                    hazards.add(z);
                }
                break;
            case "summon":
                for (int i = 0; i < c.spots.length && sk.monsters.length > 0; i++) {
                    float x = c.spots[i];
                    hazards.add(bossHazard(s, sk, new BossHit(sk.fx[0], 0.3f, s.x - x - 10, s.x - x + 10, 0.3f, sk.fx[1]), i, -1));
                    summonMob(sk.monsters[i % sk.monsters.length], x, sk.color);
                }
                break;
            case "combo":
                for (int i = 0; i < sk.hits.length; i++) hazards.add(bossHazard(s, sk, sk.hits[i], i, c.dir));
                if (sk.hop && !"fly".equals(s.move)) { s.vy = 130; s.onGround = false; }
                break;
            case "bolt":
                for (int i = 0; i < c.spots.length; i++) {
                    Hazard z = hazard("bolt", s, sk);
                    z.x = c.spots[i]; z.delay = i * 0.12f; z.r = sk.radius; z.seed = rand(0, 100);
                    hazards.add(z);
                }
                break;
            case "beam": {
                Hazard z = hazard("beam", s, sk);
                z.x = s.x + c.dir * 8; z.dir = c.dir; z.hgt = sk.height; z.life = sk.dur;
                hazards.add(z);
                shake = Math.max(shake, 5);
                break;
            }
            default:
        }
    }

    /** 빛나는 범위 공격 하나. 자리는 '보스가 오른쪽, 용사가 왼쪽'으로 계산하고 dir > 0 이면 보스를 축으로 뒤집어 그린다 (battle.js bossHazard) */
    private Hazard bossHazard(Slime s, BossSkill sk, BossHit e, int n, int dir) {
        Hazard z = hazard("hit", s, sk);
        float hx = dir > 0 ? 2 * s.x - hero.x : hero.x;
        boolean aim = e.a == -1 && sk.hits.length > 0;
        z.k = e.k; z.shape = e.shape; z.at = e.at; z.tele = e.tele; z.n = n; z.dir = dir;
        z.bx = s.x; z.by = s.y + 14;
        z.x0 = aim ? hx - e.b : s.x - e.b;
        z.x1 = aim ? hx + e.b : s.x - e.a;
        z.heavy = sk.hits.length > 0 && n == sk.hits.length - 1;
        return z;
    }

    /** 돌진: 용사 쪽으로 정해진 거리만큼 (벽에 닿으면 멈춤), 부딪히면 크게 튕겨 나간다 */
    private void chargeStep(Slime s, BossCast c, float dt) {
        Hero h = hero;
        BossSkill sk = s.skill;
        float[] b = bounds();
        s.x += c.dir * sk.speed * dt;
        s.walking = true;
        int puff = (int) Math.floor(c.t / 0.05f);
        if (puff != c.puff) { c.puff = puff; dustCloud(s.x, c.dir); dustCloud(s.x, c.dir); }
        if (!c.hit && canHurtHero(false) && Math.abs(h.x - s.x) < 6 + s.size * 6 && h.y < 14) {
            c.hit = true;
            hurtHero(s.atk, sk.mult, s.x - c.dir * 10, true, false, false, 0, null);
        }
        float pad = (s.size - 1) * 10;
        if (Math.abs(s.x - c.from) >= c.dist || s.x <= b[0] + pad || s.x >= b[1] - pad || c.t > 1.2f) {
            s.x = clamp(s.x, b[0] + pad, b[1] - pad);
            s.walking = false;
            c.done = true;
            c.t = 0;
            dust(s.x, 8);
            shake = Math.max(shake, 3);
        }
    }

    /** 부하 소환 (리치의 해골 병사 등). 몬스터가 너무 많으면 건너뛴다 */
    private void summonMob(String id, float x, int color) {
        MonDef d = null;
        if (stage != null) for (MonDef m : stage.monsters) if (m.id.equals(id)) d = m;
        if (d == null) return;
        int alive = 0;
        for (Slime m : slimes) if (!m.dead) alive++;
        if (alive + summonQ.size() >= MOB_CAP) return;
        Slime m = stageMob(d, "normal");
        m.x = x;
        int f = (int) Math.signum(hero.x - x);
        m.face = f != 0 ? f : 1;
        m.entered = true;
        m.summoned = true;
        summonQ.add(m);
        Hazard z = new Hazard();
        z.kind = "rise";
        z.x = x;
        z.color = color;
        z.life = 0.6f;
        hazards.add(z);
        burst(x, 3, color, 8, 30, 60, 0.5f, 1);
    }

    /** 보스 스킬 효과: 떨어지는 바위 · 독 웅덩이 · 회오리 · 가시 · 낙뢰 · 광선 */
    private void updateHazards(float dt) {
        if (hazards.isEmpty()) return;
        Hero h = hero;
        List<Hazard> added = new ArrayList<>();
        for (Hazard z : hazards) {
            z.t += dt;
            switch (z.kind) {
                case "nova":
                case "rise":
                    if (z.t >= z.life) z.dead = true;
                    break;
                case "hit":
                    if (!z.done && z.t >= z.at) {
                        z.done = true;
                        if (z.mult > 0) {
                            shake = Math.max(shake, z.heavy ? 4 : 2);
                            float hx = z.dir > 0 ? 2 * z.bx - h.x : h.x;
                            if (canHurtHero(false) && hx >= z.x0 - 2 && hx <= z.x1 + 2) hurtHero(z.atk, z.mult, z.bx, z.heavy, !z.heavy, false, 0, null);
                        }
                    }
                    if (z.t >= z.at + 1.8f) z.dead = true;
                    break;
                case "drop": {
                    if (z.hitT >= 0) {
                        z.hitT += dt;
                        if (z.hitT >= 0.45f) z.dead = true;
                        break;
                    }
                    if (z.t < z.delay) break;
                    z.y -= DROP_SPEED * dt;
                    if (z.y <= 0) {
                        z.y = 0;
                        z.hitT = 0;
                        boolean meteor = "meteor".equals(z.obj);
                        shake = Math.max(shake, meteor ? 6 : 3);
                        burst(z.x, 2, meteor ? 0xffffb35c : 0xffb8a58a, meteor ? 18 : 10, meteor ? 90 : 60, meteor ? 110 : 80, 0.6f, 1);
                        dust(z.x, meteor ? 10 : 6);
                        if (canHurtHero(false) && Math.abs(h.x - z.x) <= z.r && h.y < z.r + 6) hurtHero(z.atk, z.mult, z.x, true, false, false, 0, null);
                    }
                    break;
                }
                case "glob": {
                    float u = Math.min(1, z.t / z.T);
                    z.x = z.x0 + (z.tx - z.x0) * u;
                    z.y = z.y0 * (1 - u) + 72 * u * (1 - u);
                    if (u >= 1) {
                        z.dead = true;
                        Hazard p = new Hazard();
                        p.kind = "pool"; p.x = z.tx; p.r = z.r; p.color = z.color; p.atk = z.atk; p.mult = z.mult;
                        p.life = z.dur; p.tick = z.tick; p.tickT = 0; p.seed = rand(0, 50);
                        added.add(p);
                        burst(z.tx, 1, z.color, 6, 40, 40, 0.4f, 1);
                    }
                    break;
                }
                case "pool":
                case "tornado": {
                    boolean pool = "pool".equals(z.kind);
                    if (!pool) z.x += z.dir * z.speed * dt;
                    z.tickT -= dt;
                    if (z.tickT <= 0) {
                        z.tickT = z.tick;
                        float half = pool ? z.r : z.w / 2;
                        if (canHurtHero(true) && Math.abs(h.x - z.x) <= half && h.y < (pool ? 6 : 16)) hurtHero(z.atk, z.mult, z.x, false, false, true, z.color, null);
                    }
                    if (rnd.nextFloat() < dt * (pool ? 6 : 20)) {
                        Part q = new Part();
                        if (pool) { q.x = z.x + rand(-z.r, z.r); q.y = 1; q.vy = rand(8, 16); q.life = 0.5f; }
                        else { q.x = z.x + rand(-z.w / 2, z.w / 2); q.y = rand(0, 14); q.vx = rand(-20, 20); q.vy = rand(5, 20); q.life = 0.4f; }
                        q.color = z.color;
                        parts.add(q);
                        trimParts();
                    }
                    if (z.t >= z.life || z.x < -10 || z.x > W + 10) z.dead = true;
                    break;
                }
                case "spike": {
                    float k = z.t - z.delay;
                    if (k >= 0 && !z.done) {
                        z.done = true;
                        burst(z.x, 2, z.color, 5, 40, 70, 0.4f, 1);
                        if (canHurtHero(false) && Math.abs(h.x - z.x) <= z.r && h.y < 10) hurtHero(z.atk, z.mult, z.x, true, false, false, 0, null);
                    }
                    if (k > 0.6f) z.dead = true;
                    break;
                }
                case "bolt": {
                    float k = z.t - z.delay;
                    if (k >= 0 && !z.done) {
                        z.done = true;
                        flash = Math.max(flash, 0.18f);
                        flashColor = 0xfffff7c0;
                        shake = Math.max(shake, 3);
                        burst(z.x, 1, z.color, 8, 50, 60, 0.4f, 1);
                        if (canHurtHero(false) && Math.abs(h.x - z.x) <= z.r) hurtHero(z.atk, z.mult, z.x, true, false, false, 0, null);
                    }
                    if (k > 0.3f) z.dead = true;
                    break;
                }
                case "beam": {
                    if (!z.done) {
                        z.done = true;
                        float x1 = z.dir > 0 ? W : 0;
                        boolean inBeam = (h.x - z.x) * z.dir >= -4 && (x1 - h.x) * z.dir >= 0;
                        if (canHurtHero(false) && inBeam && h.y < z.hgt) hurtHero(z.atk, z.mult, z.x, true, false, false, 0, null);
                    }
                    if (z.t >= z.life) z.dead = true;
                    break;
                }
                default:
                    z.dead = true;
            }
        }
        Iterator<Hazard> it = hazards.iterator();
        while (it.hasNext()) if (it.next().dead) it.remove();
        hazards.addAll(added);
    }

    /** 사냥터 몬스터를 모두 치운다 (단계가 바뀔 때) */
    private void clearMobs() {
        for (Slime s : slimes) if (!s.dead) burst(s.x, s.y + 5, mobMain(s), 4, 40, 50, 0.4f, 1);
        slimes.clear();
        summonQ.clear();
        boss = null;
        bossCall = 0;
        mobShots.clear();
        hazards.clear();
        spawnT = Math.min(spawnT, 2);
    }

    private void updateCoins(float dt) {
        for (Coin c : coins) {
            c.t += dt;
            float dx = hero.x - c.x;
            float dy = hero.y + 10 - c.y;
            if (c.t > 0.7f && (Math.abs(dx) < 40 || c.t > 4) && !c.magnet) {
                // 가까운 것부터 차례로, 천천히 출발해 끝에서 빨라진다
                c.magnet = true;
                c.mt = -Math.min(0.25f, Math.abs(dx) * 0.006f);
            }
            if (c.magnet && (c.mt += dt) > 0) {
                float d = (float) Math.max(1, Math.hypot(dx, dy));
                float sp = Math.min(420, 30 + 900 * c.mt * c.mt);
                c.x += dx / d * sp * dt;
                c.y += dy / d * sp * dt;
                if (d < Math.max(5, sp * dt)) {
                    c.done = true;
                    // 오늘 더 주울 수 있는 만큼만 (하루 상한은 사냥터 단계가 오를수록 오른다)
                    int gain = Math.min(Math.max(1, c.value), coinsLeft);
                    if (gain > 0) {
                        coinsLeft -= gain;
                        rCoins += gain;
                        addText("+" + gain + "G", hero.x + rand(-4, 4), hero.y + 22, 0xffffd447, 1, 18, 0.8f, 0);
                    }
                }
            } else if (!c.magnet) {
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
        JSONObject art = item.optJSONObject("art");
        if (art != null && art.optJSONArray("rows") != null) {
            c.artRows = art.optJSONArray("rows");
            c.artPal = art.optJSONObject("palette");
            c.artKey = item.optString("artKey", c.slot + "|" + c.rarity);
        }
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
            case "uncommon": return 0xff5cd65c;
            case "rare": return 0xff4a9dff;
            case "epic": return 0xffb65cff;
            case "legendary": return 0xffffe03a;
            default: return 0xfff4f6fa;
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
            addText("LEGENDARY!", c.x, 36, 0xffffe03a, 2, 4, 2.2f, 0);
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
        // 단계 보스가 나와 있거나 나오는 중이면 다른 몬스터는 쉰다
        if (boss != null || bossCall > 0) {
            spawnT = rand(1.5f, 3);
            return;
        }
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
        clearFx();
        seq = new Seq();
        seq.kind = "inn";
        seq.phase = "fadeOut";
        seq.cx = hero.x;
        fadeCx = hero.x;
        addLabel(Lang.t("여관으로 옮겨지는 중…"), hero.x, 34, 0xffff8fa3, 1.6f, 1);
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
        for (Slime s : slimes) if (!s.dead) burst(s.x, s.y + 5, mobMain(s), 4, 40, 50, 0.4f, 1);
        slimes.clear();
        summonQ.clear();
        coins.clear();
        boss = null;
        bossCall = 0;
        clearFx();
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
                if (q.t >= 1.7f && !q.said) { q.said = true; addLabel(Lang.t("여관에서 깨어났다…"), h.x, 36, 0xffffe9a8, 2.4f, 1); }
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
                if (q.t > 2.5f && !q.b1) { q.b1 = true; say(Lang.t("아야야… 조금만 쉬자"), 3); }
                if (q.t > 11 && !q.b2) { q.b2 = true; say(Lang.t("붕대 감으니 좀 낫네"), 3); }
                if (h.hp >= maxHp) { h.hp = maxHp; say(Lang.t("다 나았다! 배고파~ 밥 먹으러 가자"), 2.6f); next("toStairs"); }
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
                if (walkTo(L[2] + 19, 20, dt)) { h.face = -1; h.sit = true; say(Lang.t("수프랑 고기 주세요!"), 2.2f); next("order"); }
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
                        addLabel(Lang.t("맛있게 드세요~"), npc.x, 32, 0xffffe9a8, 1.6f, 1);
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
                    if (bite % 3 == 0) addLabel(Lang.t("냠냠"), h.x - 4, 30, 0xffffd447, 0.9f, 1);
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
                if (q.t >= 0.4f) leaveToField(Lang.t("다시 사냥터로!"));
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
        addLabel(Lang.t("튼튼해졌다!"), hero.x, 38, 0xffffd447, 2.2f, 1.3f);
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
        clearFx();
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
        p.name = a.optString("name", Lang.t("던전"));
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
            p.bossName = boss.optString("name", Lang.t("보스"));
            p.bossColor = boss.optString("color", "gold");
            p.bossArt = boss.optString("art", "");
            p.bossMotion = boss.optString("motion", "");
            JSONArray au = boss.optJSONArray("aura");
            if (au != null) {
                p.auraKind = au.optString(0, "");
                p.auraA = parse(au.optString(1, "#ffffff"), Color.WHITE);
                p.auraB = parse(au.optString(2, "#ffffff"), Color.WHITE);
            }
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
            JSONArray wo = a.optJSONArray("wounds");
            if (wo != null) {
                p.wounds = new float[wo.length()][4];
                for (int i = 0; i < wo.length(); i++) {
                    JSONArray row = wo.optJSONArray(i);
                    if (row != null) for (int k = 0; k < 4; k++) p.wounds[i][k] = (float) row.optDouble(k, 0);
                }
            }
            p.fall = (float) a.optDouble("fall", -1);
            JSONArray al = a.optJSONArray("allies");
            if (al != null) for (int i = 0; i < al.length() && i < 3; i++) p.allies.add(al.optJSONObject(i));
            JSONObject cs = a.optJSONObject("castSkills");
            if (cs != null) {
                Iterator<String> keys = cs.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    p.castSkills.put(k, SkillFx.Auto.parse(cs.optJSONObject(k)));
                }
            }
            JSONArray ca = a.optJSONArray("casts");
            if (ca != null) {
                p.casts = new Cast[ca.length()];
                for (int i = 0; i < ca.length(); i++) {
                    JSONArray row = ca.optJSONArray(i);
                    Cast c = new Cast();
                    if (row != null) {
                        c.sec = row.optInt(0);
                        c.who = row.optInt(1);
                        c.dmg = (float) row.optDouble(2, 0);
                        c.job = row.optString(3, "");
                    }
                    p.casts[i] = c;
                }
            }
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
        String c = o.optString("color", "#ffffff");
        k.rainbow = "rainbow".equals(c);
        k.color = k.rainbow ? RAINBOW[0] : parse(c, Color.WHITE);
        k.dur = (float) o.optDouble("dur", 1);
        JSONArray path = o.optJSONArray("path");
        if (path != null) {
            k.path = new double[path.length()][];
            k.frames = new String[path.length()];
            for (int i = 0; i < path.length(); i++) {
                JSONArray q = path.optJSONArray(i);
                k.path[i] = new double[]{q.optDouble(0, 0), q.optDouble(1, 0), q.optDouble(2, 0), q.optDouble(4, 0)};
                k.frames[i] = q.optString(3, "idle");
            }
        }
        JSONArray land = o.optJSONArray("land");
        if (land != null) {
            k.land = new float[land.length()];
            for (int i = 0; i < land.length(); i++) k.land[i] = (float) land.optDouble(i, 0);
        }
        JSONArray hits = o.optJSONArray("hits");
        if (hits != null && k.path.length > 0) {
            k.hits = new Hit[hits.length()];
            for (int i = 0; i < hits.length(); i++) {
                JSONArray q = hits.optJSONArray(i);
                Hit h = k.hits[i] = new Hit();
                h.kind = q.optString(0, "");
                h.at = (float) q.optDouble(1, 0);
                h.a = (float) q.optDouble(2, 0);
                h.b = (float) q.optDouble(3, 0);
                h.tele = (float) Math.max(0.05, q.optDouble(4, 0.4));
                h.shape = q.optString(5, "");
            }
        }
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
        say(p.name + josaRo(p.name) + Lang.t(" 출발!"), 2.4f);
    }

    /**
     * 던전 가는 길이 용사 자리의 작은 칸에서 커지는 정도 (0~1, 그 밖의 장면은 1).
     * 무대 칸이 오른쪽 자리로 미끄러지는 비율이고, 그림(FieldRenderer)은 같은 비율로 무대를 화면 끝까지 넓힌다.
     */
    float travelGrow() {
        if (!"travel".equals(scene) || seq == null || seq.from == null || seq.to == null) return 1;
        float u = clamp(seq.t / Math.max(0.3f, Math.min(1.2f, seq.dur * 0.6f)), 0, 1);
        return u * u * (3 - 2 * u);
    }

    private void stepTravel(float dt) {
        if (seq.from != null && seq.to != null && panel != null) {
            float u = travelGrow();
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
            p.bossX = panel.x1() - (p.bossArt.isEmpty() ? 24 : 30);
            // 원거리 직업은 사거리만큼 뒤에서 쏜다 (무대 안에서)
            p.spot = bossSpot(p, attack);
            p.lastSec = -1;
            p.moveSec = -1;
            p.move = null;
            p.left = p.hp;
            p.dead = false;
            // 지난 자동 시전은 건너뛴다
            float nowSec = (wall() - p.startAt) / 1000f;
            raidEnter(p, nowSec);
            p.castIdx = 0;
            while (p.castIdx < p.casts.length && p.casts[p.castIdx].sec < nowSec - 0.5f) p.castIdx++;
            // 이미 싸우는 중(늦게 들어옴)이면 보스 앞에서, 아니면 무대 왼쪽에서 달려간다
            boolean late = nowSec >= p.fromSec - 0.3f;
            hero.x = late ? p.spot : panel.x0 + 14;
            // 파티원 자리: 전사는 보스 앞, 원거리는 사거리만큼 뒤 (같은 쪽끼리 9도트씩 뒤로, 용사 자리는 비켜서)
            int[] used = new int[2];
            for (int i = 0; i < p.allies.size(); i++) {
                Ally a = new Ally();
                a.gear = p.allies.get(i);
                a.wt = a.gear != null ? a.gear.optString("weaponType", "sword") : "sword";
                if (a.wt == null || a.wt.isEmpty() || "null".equals(a.wt)) a.wt = "sword";
                SkillFx.Attack aa = attackFor(a.wt);
                int k = used[aa.melee() ? 0 : 1]++;
                float spot = bossSpot(p, aa) - 10 - k * 9;
                if (Math.abs(spot - p.spot) < 8) spot -= 12;
                a.tx = Math.max(panel.x0 + 8, spot);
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
        addLabel(p.boss ? p.name + Lang.t(" 도착! ") + p.bossName : p.name + Lang.t(" 도착!"), panel.x0 + panel.w / 2, 40, 0xffffe9a8, 2.2f, 1);
    }

    /** 보스 앞 서는 자리: 근접은 바로 앞, 원거리는 사거리만큼 뒤 */
    float bossSpot(Place p, SkillFx.Attack atk) {
        float back = atk.melee() ? 0 : Math.round((atk.range - 14) * 0.5f);
        return Math.max(panel.x0 + 16, p.bossX - 30 - back);
    }

    /** 보스전 자동 시전 (전투 시간표 = 계산과 같은 때): 나 · 보이는 파티원의 스킬 이펙트 + 스킬 피해 숫자 */
    private void bossCasts(Place p, float t) {
        Hero h = hero;
        while (p.castIdx < p.casts.length && p.casts[p.castIdx].sec <= t) {
            Cast c = p.casts[p.castIdx++];
            if (t - c.sec > 0.6f || p.dead || c.who > allies.size()) continue;
            SkillFx.Auto a = c.job == null ? null : p.castSkills.get(c.job);
            if (a == null) continue;
            Ally ally = c.who == 0 ? null : allies.get(c.who - 1);
            Mover who = ally == null ? h : ally;
            // 돌진 · 도약 중인 사람은 다음 돌진 · 도약을 건너뛴다 (피해 숫자는 그대로)
            boolean busy = who.mvLock > 0 && !who.mvHold && !a.still();
            float bxNow = bossNowX(p);
            SkillFx.Fx f = SkillFx.castFx(a, who.x, 1, bxNow - 6, new float[]{bxNow - 6}, 11, true);
            f.owner = who;
            if (!busy) skillFx.add(f);
            // 스킬 피해 숫자: 보스 몸 위에 (내 것은 크게 가운데, 파티원은 작게 왼쪽 아래부터 한 줄씩) — 같은 초에 여럿이 써도 겹치지 않고 보스 이름표를 가리지 않게
            // 스킬이 처음 맞힐 때 뜬다
            boolean me = ally == null;
            f.bossText = String.format(Locale.ROOT, "%,d", Math.round(c.dmg));
            f.bossNumX = me ? bxNow - 2 + rand(-3, 3) : bxNow - 16 + rand(-2, 2);
            f.bossNumY = me ? 20 : c.who * 6 - 2;
            f.bossNumColor = a.color;
            f.bossNumScale = me ? 2 : 1;
            f.bossNumDelay = c.who * 0.12f;
            f.bossNumShown = false;
            if (busy) showBossNum(f);
            if (ally == null) {
                h.castT = 0.35f;
                h.castColor = a.color;
                addLabel(a.name, h.x, 30, a.color, 1.3f, 0.9f, 4, true);
            } else {
                ally.swing = 0.36f;
            }
        }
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
        // 보스전은 쉬지 않고 깎이므로 잃은 만큼이 늘 조금 뒤따라온다
        p.lagHp = p.lagHp > p.left ? p.left + (p.lagHp - p.left) * (float) Math.exp(-1.6f * dt) : p.left;
        float bx = bossNowX(p);
        if (!p.dead && p.left <= 0) {
            p.deadDx = bx - p.bossX;
            p.dead = true;
            p.deadT = 0;
            p.move = null;
            hitStop(0.2f, true);
            burst(bx, 18, 0xffffd447, 26, 110, 140, 0.9f, 2);
            burst(bx, 18, Color.WHITE, 14, 80, 120, 0.7f, 1);
            shake = Math.max(shake, 6);
            addText("BOSS DOWN!", bx, 40, 0xffffd447, 2, 22, 2f, 0);
        }
        if (p.dead) p.deadT += dt;
        else if (t >= 0 && t < p.T && p.hp > 0) {
            if (p.left / p.hp > RAGE) p.rage = false;
            else {
                if (!p.rage) { p.rage = true; p.steamT = 0; rageStart(bx, 30); }
                p.steamT -= dt;
                if (p.steamT <= 0) { p.steamT = 0.28f; steam(bx, 30); }
            }
        }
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
        if (t >= 0) bossCasts(p, t);
        raidFall(p, t);
        Hero h = hero;
        // 용사 (스킬로 움직이는 중이면 스킬에 맡긴다)
        if ("faint".equals(h.state)) {
            h.run = false; // 쓰러졌다: 파티원이 이어서 싸운다
        } else if (h.mvLock > 0) {
            // 스킬 움직임
        } else if ("attack".equals(h.state)) {
            float dur = h.atkDur > 0 ? h.atkDur : 0.36f;
            if (!h.hitDone && h.t >= dur / 3) {
                h.hitDone = true;
                if (!p.dead) {
                    if (attack.melee()) { p.hurt = 0.12f; burst(bx - 12, 14, Color.WHITE, 4, 40, 50, 0.3f, 1); }
                    else fireShot(null, true);
                }
            }
            if (h.t >= dur) setState("idle");
        } else if ("cheer".equals(h.state)) {
            if (h.t >= 0.7f && h.y == 0) setState("idle");
        } else if (!p.dead && t < from) {
            // 0초에 맞춰 보스 앞으로 달려간다
            float d = Math.abs(p.spot - h.x);
            h.run = d > 1;
            if (walkTo(p.spot, Math.max(RUN_SPEED, d / Math.max(0.15f, from - t - 0.2f)), dt)) { h.run = false; h.face = 1; }
        } else if (!p.dead) {
            h.run = false;
            if (walkTo(p.spot, heroSpeed(), dt)) {
                h.face = 1;
                h.atkCd = Math.max(0, h.atkCd - dt);
                if (h.atkCd <= 0) startAttack(null);
            }
        } else if (p.dead && "idle".equals(h.state) && h.y == 0 && rnd.nextFloat() < dt) {
            setState("cheer");
            h.vy = 100;
        }
        // 파티원: 뒤따라 들어와 자리를 잡고 함께 때린다
        for (Ally a : allies) {
            a.hit = Math.max(0, a.hit - dt);
            a.swing = Math.max(0, a.swing - dt);
            if (a.mvLock > 0) { a.mvLock = Math.max(0, a.mvLock - dt); continue; }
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
            if (!p.dead && t >= from && a.atkT > 0.9f + (a.phase % 0.6f)) {
                a.atkT = 0;
                a.swing = 0.36f;
                // 원거리 파티원도 쏜다 (보이기만, 피해는 전투 시간표)
                SkillFx.Attack aa = attackFor(a.wt);
                if (!aa.melee()) {
                    Pose b = bossNow(p);
                    SkillFx.Shot shot = SkillFx.makeShot(aa, a.x + SkillFx.shotFwd(aa.proj), SkillFx.shotUp(aa.proj), 1, p.bossX + b.dx - 8, 10 + b.dy, projColor(aa.proj), 0);
                    shot.boss = true;
                    shots.add(shot);
                }
            }
        }
    }

    /** 레이드: 가득 찬 체력으로 들어간다. 늦게 화면을 열었으면 지금까지 맞은 만큼 깎고 시작 */
    private void raidEnter(Place p, float t) {
        if (p.wounds.length == 0) return;
        p.hpBefore = hero.hp;
        hero.hp = maxHp;
        for (float[] w : p.wounds) if (w[1] <= t) hero.hp = w[3];
        hero.lagHp = hero.hp;
    }

    /** 레이드: 결과 계산과 같은 때에 쓰러진다 */
    private void raidFall(Place p, float t) {
        Hero h = hero;
        if (p.wounds.length == 0 || "faint".equals(h.state)) return;
        if (p.fall < 0 || p.dead || t < p.fall) { h.hp = Math.max(1, h.hp); return; }
        h.hp = 0;
        h.mvLock = 0;
        h.y = 0;
        setState("faint");
        shake = Math.max(shake, 6);
        burst(h.x, 8, 0xffff4d6d, 16, 70, 90, 0.7f, 1);
        addLabel(allies.isEmpty() ? Lang.t("쓰러졌다…") : Lang.t("쓰러졌다! 파티가 이어서 싸운다"), h.x, 30, 0xffff8fa3, 2.4f, 1);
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
        // 발이 땅에 쿵 닿는 순간: 화면이 흔들리고 먼지가 인다
        while (m.landN < m.def.land.length && mt >= m.def.land[m.landN]) {
            m.landN++;
            float x = p.bossX + bossPose(p, t, new Pose()).dx;
            shake = Math.max(shake, 4);
            for (int k = 0; k < 3; k++) { dustCloud(x - 6, 1); dustCloud(x + 6, -1); }
        }
        // 공격이 하나씩 터진다. 용사에게 닿는 것끼리 피해를 나눠 가진다
        for (int i = 0; i < m.def.hits.length; i++) {
            Hit hit = m.def.hits[i];
            if (m.done[i] || mt < hit.at) continue;
            m.done[i] = true;
            shake = Math.max(shake, m.skill ? 3 : 2);
            if (m.onHero[i]) partyHit(m, (m.skill ? SKILL_PCT : ATK_PCT) / m.onCount, hit.x0(m), hit.x1(m));
        }
        if (mt >= m.def.dur) p.move = null;
    }

    private void startMove(Place p, int m, int sec) {
        int at = m > 0 ? m - 1 : 2;
        if (p.skills.length <= at || p.skills[at].hits.length == 0) return;
        Skill def = p.skills[at];
        Move mv = new Move();
        mv.skill = m > 0;
        mv.idx = Math.max(0, m - 1);
        mv.sec = sec;
        mv.def = def;
        mv.reach = Math.max(0, p.bossX - (hero.x + 18));
        // 자리는 시작할 때 정한다: 무대 왼쪽 끝(lo) ~ 보스 앞(hi), 용사가 선 곳
        float left = hero.x;
        for (Ally a : allies) left = Math.min(left, a.x);
        mv.heroX = hero.x;
        mv.hi = p.bossX - 16;
        mv.lo = Math.min(mv.hi - 60, Math.max(panel != null ? panel.x0 + 4 : 4, left - 60));
        mv.aim();
        p.move = mv;
        if (!def.name.isEmpty()) addLabel(Lang.t("「") + def.name + Lang.t("」"), p.bossX - 6, 46, def.rainbow ? Color.WHITE : def.color, 1.8f, 1);
    }

    /** 보스 공격이 닿는다. 레이드는 결과 계산과 같은 진짜 피해(wounds), 필드 보스는 연출만 (최대의 30% 아래로는 막아 냄). 파티원도 번쩍 */
    private void partyHit(Move m, float pct, float x0, float x1) {
        Hero h = hero;
        int color = m.def != null ? fxColor(m.def, 0) : Color.WHITE;
        shake = Math.max(shake, m.skill ? 4 : 2);
        burst(h.x, 10, color, m.skill ? 8 : 4, 50, 60, 0.4f, 1);
        boolean real = place != null && place.wounds.length > 0;
        float[] row = real ? place.woundAt(m.sec) : null;
        int dmg = row != null ? Math.round(row[2] / Math.max(1, m.onCount)) : Math.max(1, Math.round(maxHp * pct));
        if ("faint".equals(h.state)) {
            // 이미 쓰러졌다
        } else if (row != null) {
            m.landed++;
            if (row[2] <= 0) {
                if (m.landed == 1) addText("MISS", h.x, h.y + 28, 0xff9fd8ff, 1, 22, 0.8f, 0);
            } else {
                lagHit(h);
                h.hp = m.landed >= m.onCount ? row[3] : Math.max(1, h.hp - dmg);
                h.lastHit = time;
                boolean big = row[2] >= maxHp * 0.2f;
                addText("-" + dmg, h.x, h.y + 28, 0xffff4d6d, big && m.onCount < 3 ? 2 : 1, 22, 0.9f, 0);
                if (big) hitStop(0.07f, false);
            }
        } else if (real) {
            // 시각표에 없는 마지막 공격: 연출만
        } else if (h.hp - dmg < maxHp * HP_FLOOR) {
            addText("GUARD", h.x, h.y + 28, 0xff9fd8ff, 1, 22, 0.8f, 0);
        } else {
            lagHit(h);
            h.hp -= dmg;
            h.lastHit = time;
            addText("-" + dmg, h.x, h.y + 28, 0xffff6d6d, 1, 22, 0.9f, 0);
        }
        h.hitFlash = 0.12f;
        if (!"attack".equals(h.state)) h.x -= 2;
        for (Ally a : allies) {
            if (a.x < x0 - 4 || a.x > x1 + 4) continue;
            a.hit = 0.15f;
            if (m.skill) burst(a.x, 10, color, 4, 40, 50, 0.35f, 1);
        }
    }

    int fxColor(Skill def, int i) {
        return def.rainbow ? RAINBOW[Math.floorMod(i + (int) Math.floor(time * 12), RAINBOW.length)] : def.color;
    }

    /**
     * 보스 그림의 위치 · 모양 (boss-moves.js bossMotion 과 같은 식: 공격 · 스킬마다 몸이 다르게 움직이고, 쉬는 동안엔 앞뒤로 깡충).
     * 쓰러지면 그 자리에서 사라진다.
     */
    Pose bossPose(Place p, float t, Pose out) {
        if (p.dead) return pose(out, Math.round(p.deadDx), 0, "hurt");
        return bossMotion(t, p.move, p.hurt > 0, p.bossMotion, out);
    }

    private final Pose nowPose = new Pose();

    /** 지금 보스 몸 (dx · 떠 있는 높이 dy): 화살 · 스킬 · 피해 숫자가 움직이는 보스를 따라간다 */
    Pose bossNow(Place p) {
        return bossPose(p, (wall() - p.startAt) / 1000f, nowPose);
    }

    float bossNowX(Place p) {
        return p.bossX + bossNow(p).dx;
    }

    /** 보스 그림은 오른쪽을 본다. 용사가 왼쪽에 있으면 뒤집어서 용사 쪽을 본다: -1 왼쪽 · 1 오른쪽 */
    static int bossFace(float heroX, float bossX) {
        return heroX > bossX ? 1 : -1;
    }

    private static double mod(double a, double n) {
        return ((a % n) + n) % n;
    }

    private static int round(double v) {
        return (int) Math.round(v);
    }

    private static int arc(double u, double h) {
        return round(Math.sin(u * Math.PI) * h);
    }

    private static double ease(double u) {
        return u * u * (3 - 2 * u);
    }

    /** hz 번씩 a · b 번갈아 */
    private static String flick(double t, double hz, String a, String b) {
        return Math.floorMod((long) Math.floor(t * hz), 2L) == 1 ? a : b;
    }

    private static Pose pose(Pose out, int dx, int dy, String frame) {
        out.dx = dx;
        out.dy = dy;
        out.frame = frame;
        return out;
    }

    /**
     * 보스 몸의 위치 · 모양: 전투 t 초에 dx(오른쪽 +) · dy(위로 +) · frame. boss-moves.js bossMotion 과 한 줄씩 같은 식.
     * move 가 없으면 쉬는 동안 앞뒤로 깡충. 동작 중에는 그 보스 패턴의 path 를 따라간다.
     */
    static Pose bossMotion(double t, Move move, boolean hurt, String motion, Pose out) {
        if (move != null) pathPose(t - move.sec, move.def, move.reach, out);
        else idleHop(t, hurt ? "hurt" : flick(t, 2, "squash", "idle"), out);
        if ("fly".equals(motion)) {
            // 날개 보스: 떠서 넘실, 쉬는 동안 날갯짓. 동작을 시작하면 내려와서 하고 다시 떠오른다
            int h = 5 + round(2 * Math.sin(t * 3));
            double k = 1;
            if (move != null) {
                double mt = t - move.sec;
                k = Math.min(1, Math.max(0, Math.max(1 - mt / 0.2, (mt - (move.def.dur - 0.15)) / 0.15)));
            }
            return pose(out, out.dx, Math.max(out.dy, round(h * k)), move != null || hurt ? out.frame : flick(t, 3, "squash", "stretch"));
        }
        // 무거운 보스는 쉬는 동안 쿵쿵 걷고, 미끄러지는 보스는 땅에 붙어 움직인다
        if (!motion.isEmpty() && move == null) return pose(out, out.dx, "walk".equals(motion) ? Math.min(1, out.dy) : 0, hurt ? "hurt" : flick(t, 1, "squash", "idle"));
        return out;
    }

    /** 패턴의 path 를 따라간다 (boss-moves.js pathPose). 모양: charge 부르르 · flap 날갯짓 · shiver 떨기 · hide 모습을 감춤 */
    private static Pose pathPose(double mt, Skill def, double reach, Pose out) {
        double[][] path = def.path;
        if (path.length == 0) return pose(out, 0, 0, "idle");
        int i = 0;
        while (i < path.length - 1 && mt >= path[i + 1][0]) i++;
        double[] a = path[i];
        double[] b = path[Math.min(path.length - 1, i + 1)];
        double u = b == a ? 0 : ease(Math.max(0, Math.min(1, (mt - a[0]) / (b[0] - a[0]))));
        double near = a[3] + (b[3] - a[3]) * u;
        int dx = round(a[1] + (b[1] - a[1]) * u - near * reach);
        int dy = round(a[2] + (b[2] - a[2]) * u);
        String frame = def.frames[i];
        if ("charge".equals(frame)) frame = flick(mt, 10, "squash", "idle");
        else if ("flap".equals(frame)) frame = flick(mt, 7, "squash", "stretch");
        else if ("shiver".equals(frame)) {
            dx += Math.floorMod((long) Math.floor(mt * 20), 2L) == 1 ? 1 : -1;
            frame = "squash";
        }
        return pose(out, dx, dy, frame);
    }

    /** 쉬는 동안: 동작과 동작 사이(2.0~3.8초)에 용사 쪽으로 한 번 깡충, 잠시 뒤 제자리로 깡충. 동작이 시작할 때는 늘 제자리. 스킬 뒤에는 깡충 없이 쉰다 */
    private static Pose idleHop(double t, String base, Pose out) {
        double u = mod(t - MOVE_FIRST, MOVE_EVERY);
        if (u < 2.0 || moveAt((int) Math.round(t - u)) > 0) return pose(out, 0, 0, base);
        if (u < 2.4) { double s = (u - 2.0) / 0.4; return pose(out, -round(6 * s), arc(s, 5), "stretch"); }
        if (u < 2.55) return pose(out, -6, 0, "squash");
        if (u < 3.2) return pose(out, -6, 0, base);
        if (u < 3.6) { double s = (u - 3.2) / 0.4; return pose(out, round(6 * s) - 6, arc(s, 5), "stretch"); }
        if (u < 3.75) return pose(out, 0, 0, "squash");
        return pose(out, 0, 0, base);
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
        String text = Lang.t("돌아가자!");
        boolean win = false;
        if ("raid".equals(prev.kind)) {
            win = res != null && res.optBoolean("win");
            text = res == null ? Lang.t("레이드 끝!") : win ? Lang.t("토벌 성공!") : res.optBoolean("giveUp") ? Lang.t("후퇴…") : Lang.t("토벌 실패…");
        } else if ("fieldBoss".equals(prev.kind)) {
            win = res != null && res.optBoolean("killed");
            text = res != null ? Lang.t("딜 ") + res.optInt("rank") + Lang.t("위!") : Lang.t("필드 보스 끝!");
        } else if ("day".equals(prev.kind)) {
            text = res != null && res.optInt("count") > 0 ? Lang.t("보석 ") + res.optInt("count") + Lang.t("개 획득!") : Lang.t("사냥 끝!");
        }
        Place p = place;
        if (win && p != null && p.boss && !p.dead) {
            float bx = bossNowX(p);
            p.deadDx = bx - p.bossX;
            p.left = 0; p.dead = true; p.deadT = 0;
            burst(bx, 18, 0xffffd447, 26, 110, 140, 0.9f, 2);
        }
        slimes.clear();
        // 레이드에서 맞은 체력은 두고 온다 (쓰러졌어도 사냥터로는 걸어서 돌아간다)
        if (p != null && p.hpBefore >= 0) hero.hp = Math.max(1, Math.min(maxHp, p.hpBefore));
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
        if (seq.t >= 2.6f) { hero.run = false; leaveToField(Lang.t("사냥터 도착!")); }
    }

    /* ── 앱에서 오는 일 ─────────────────────────────── */

    synchronized void setup(JSONObject o) {
        calmFx = o.optBoolean("calmFx", false);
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
        if (g != null) {
            gear = g;
            JSONObject fx = g.optJSONObject("setFx");
            String kind = fx == null ? "" : fx.optString("kind", "");
            setFxKind = kind.isEmpty() ? null : kind;
            setFxC1 = fx == null ? 0 : PixelArt.color(fx.optString("c1", null));
            setFxC2 = fx == null ? 0 : PixelArt.color(fx.optString("c2", null));
        }
        JSONObject sp = o.optJSONObject("spawn");
        if (sp != null) {
            spawnMin = (float) sp.optDouble("min", spawnMin);
            spawnMax = (float) sp.optDouble("max", spawnMax);
            spawnMaxAlive = sp.optInt("alive", spawnMaxAlive);
        }
        // 직업 전투 방식: 기본 공격 · 무기 계열별 공격 · 패시브 · 원소 빛깔 · 자동 시전 스킬
        if (o.has("attack")) attack = SkillFx.Attack.parse(o.optJSONObject("attack"));
        JSONObject ats = o.optJSONObject("attacks");
        if (ats != null) {
            attacks.clear();
            Iterator<String> keys = ats.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                attacks.put(k, SkillFx.Attack.parse(ats.optJSONObject(k)));
            }
        }
        JSONObject ps = o.optJSONObject("passive");
        if (ps != null) {
            aspd = (float) ps.optDouble("aspd", 0);
            move = (float) ps.optDouble("move", 0);
            regen = (float) ps.optDouble("regen", 0);
            leech = (float) ps.optDouble("leech", 0);
            dodge = (float) ps.optDouble("dodge", 0);
            onKill = (float) ps.optDouble("onKill", 0);
            multicast = (float) ps.optDouble("multicast", 0);
        }
        if (o.has("glow")) shotGlow = SkillFx.hex(o.optString("glow", ""), 0);
        // 사냥터 단계: 바뀌면(보스 처치 · 관리자) 남은 몬스터는 사라지고 새 단계 몬스터가 나온다
        StageInfo ns = StageInfo.parse(o.optJSONObject("stage"));
        if (ns != null) {
            if (stage == null || ns.n != stageN) {
                boolean changed = stage != null;
                stage = ns;
                stageN = ns.n;
                bossDown = 0;
                bossCall = 0;
                if (changed && "field".equals(scene)) clearMobs();
            } else {
                stage = ns;
                if (bossDown != 0 && ns.kills < ns.target) bossDown = 0;
            }
        }
        JSONArray au = o.optJSONArray("autos");
        if (au != null) {
            autos.clear();
            for (int i = 0; i < au.length(); i++) autos.add(SkillFx.Auto.parse(au.optJSONObject(i)));
            if (!sigOf(autos).equals(autoSig)) resetAutos();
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
        if ("faint".equals(hero.state)) return bossScene() ? Lang.t("레이드에서 쓰러졌다!") : Lang.t("쓰러졌다! 여관으로 옮겨지는 중…");
        if ("inn".equals(scene) || (seq != null && "inn".equals(seq.kind))) {
            if (food != null) return Lang.t("여관 식당에서 밥 먹는 중");
            return Lang.t("여관에서 회복 중 · HP ") + pct + "%";
        }
        if ("travel".equals(scene)) {
            if (place != null) return place.name + josaRo(place.name) + Lang.t(" 가는 중");
            return Lang.t("사냥터로 돌아가는 중");
        }
        if ("dungeon".equals(scene) && place != null) {
            if (place.boss) {
                int left = Math.round(100f * Math.max(0, place.left) / Math.max(1, place.hp));
                return place.dead ? place.bossName + Lang.t(" 토벌!") : place.bossName + Lang.t(" 전투 중 · 보스 ") + left + "%";
            }
            return place.name + Lang.t("에서 보석 사냥 중");
        }
        if (stage != null) {
            if (boss != null && !boss.dead) {
                int left = Math.round(100f * Math.max(0, boss.hp) / Math.max(1, boss.maxHp));
                return boss.name + Lang.t(" 전투 중 · 보스 ") + left + "%";
            }
            if (bossCall > 0 && stage.boss != null) return stage.boss.name + Lang.t(" 등장!");
            return stage.n + Lang.t("단계 ") + stage.name + Lang.t("에서 사냥 중");
        }
        return Lang.t("사냥터에서 슬라임 사냥 중");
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
                        addText(String.valueOf(Math.round(place.extra - before)), bossNowX(place) + rand(-6, 6), 30, 0xffffd447, 1, 22, 0.8f, 0);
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
            case "fieldStage": {
                // 단계 보스 처치 → 다음 사냥터 (몬스터가 바뀌고 더 강해진다)
                if ("field".equals(scene)) clearMobs();
                bubble = null;
                boolean fin = ev.optBoolean("final");
                addText("STAGE CLEAR!", h.x, h.y + 36, 0xffffd447, 2, 3, 2.6f, 0);
                addLabel(fin ? Lang.t("마지막 사냥터의 보스를 쓰러뜨렸다!") : ev.optInt("to", stageN) + Lang.t("단계 「") + ev.optString("name", "") + Lang.t("」"), h.x, h.y + 30, 0xff7fe3ff, 3.4f, 1.2f, 2, false);
                labels.get(labels.size() - 1).t = -0.3f;
                flash = 0.45f;
                flashColor = 0xfffff3b0;
                sparkle(h.x, 4, 0xffffd447, 24);
                sparkle(h.x, 4, 0xff7fe3ff, 12);
                break;
            }
            case "fieldXp": {
                // 사냥 경험치 (몇 마리마다 1씩 모여서)
                int xp = ev.optInt("xp");
                if (xp > 0) addText("+" + xp + " EXP", h.x, h.y + 26, 0xff7fe3ff, 1, 22, 1.1f, 0);
                break;
            }
            case "replaced":
                // 다른 모험(백업 불러오기)으로 바뀜: 사냥터에서 새로 시작
                slimes.clear();
                summonQ.clear();
                coins.clear();
                chests.clear();
                clearFx();
                boss = null;
                bossCall = 0;
                bossDown = 0;
                rFieldKills = 0;
                rBoss = 0;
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
        if ("dungeon".equals(scene) && place != null && place.boss && !place.dead && Math.abs(x - bossNowX(place)) < 22) return "boss";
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
            // 사냥터: 지금 단계에서 잡은 수 · 그 단계 · 쓰러뜨린 단계 보스
            rep.put("fieldKills", rFieldKills);
            if (stage != null) rep.put("stage", stageN);
            rep.put("boss", rBoss);
            rep.put("visSec", Math.round(rVisSec));
            out.put("report", rep);
            rVisSec = 0;
            rKills = 0; rKings = 0; rCoins = 0; rFaints = 0; rDgKills = 0; rFieldKills = 0; rBoss = 0;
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
            o.put("rFieldKills", rFieldKills);
            o.put("rBoss", rBoss);
            o.put("stageN", stageN);
            o.put("bossDown", bossDown);
            o.put("savedAt", wall());
            o.put("rVisSec", rVisSec);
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
            rFieldKills = o.optInt("rFieldKills");
            rBoss = o.optInt("rBoss");
            rVisSec = (float) o.optDouble("rVisSec", 0);
            // 쓰러뜨린 보스: 아직 같은 단계면 기억 (앱이 기록을 가져가 단계가 오를 때까지 다시 안 나온다)
            if (stage != null && o.optInt("stageN", -1) == stage.n) bossDown = o.optInt("bossDown", 0);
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
