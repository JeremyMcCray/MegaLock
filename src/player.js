// The movement controller. Pure logic: give it a World and per-tick input, read back pos/vel/state.
//
// Ground and air movement follow the Quake/Source player-move model (PM_Friction, PM_Accelerate,
// PM_AirAccelerate with the 30 hu/s wish-speed clamp), which is what makes bunny hopping and air
// strafing fall out of the maths instead of being special-cased. On top of that sit Deadlock's
// stamina moves: ground dash, air dash, dash jump, down dash, air jump, wall jump, slide, mantle.
// Aaron's anchor line hangs the hero from a point (`tether`, set by abilities.js: anchor). Coil's
// stilts (`mods.stilts`) bounce her off the ground and take away her slide; Hush swaps places with
// her dummy (`swapTo`, called by natter.js).
// All tuning lives in config.js with its source noted.

import { MOVE as M, TETHER as T, STILTS as S } from './config.js';
import { clamp, lerp, smooth } from './util.js';

const UP = { x: 0, y: 1, z: 0 };

export class PlayerController {
  constructor(world) {
    this.world = world;
    this.pos = { x: 0, y: 0, z: 0 };
    this.prevPos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.groundN = { x: 0, y: 1, z: 0 };
    this.tn = { x: 0, y: 1, z: 0 };
    this.hit = { nx: 0, nz: 0, box: null, depth: 0 };
    this.events = [];
    // upgrades write into these
    this.mods = {
      speed: 1,
      jump: 1,
      staminaMax: M.STAMINA_MAX,
      staminaRegen: 1,
      airJumps: 1,
      airDashes: 1,
      slideFriction: 1,
      freeSlide: 0, // a slide faster than this (m/s) loses nothing to friction; 0 for none (Kai: 17.5)
      dragStart: M.DRAG_START, // where the soft speed cap starts (m/s; Kai: 17.6)
      uphill: 1, // how much of a hill's pull back a slide up it feels (Kai: 0.5)
      airAccel: 1,
      dashDist: 1,
      groundSpeed: 1, // the share of run speed the hero runs at on the ground (Coil: 0.9)
      stilts: false, // Coil's stilts: no slide, a bounce off every touch of the ground, crouch plants them
    };
    this.reset();
  }

  reset() {
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.onGround = false;
    this.surfing = false;
    this.crouching = false;
    this.sliding = false;
    this.wallSliding = false;
    this.height = M.HEIGHT;
    this.stamina = this.mods.staminaMax;
    this.airTime = 0;
    this.groundTime = 0;
    this.jumped = false;
    this.jumpBuffer = 0;
    this.airJumpsUsed = 0;
    this.airDashesUsed = 0;
    this.downDashUsed = 0;
    this.wallJumps = 0;
    this.fatigue = 0;
    this.slamming = false;
    this.dashT = -1;
    this.dashAir = false;
    this.dashDur = 0;
    this.dashSpeed = 0;
    this.dashDx = 0;
    this.dashDz = 0;
    this.dashPre = 0;
    this.dashJumpLocked = false;
    this.dashJumpQueued = false;
    this.dashJumpWindow = false;
    this.sinceDashJump = 99;
    this.sinceDash = 99;
    this.slideT = 0;
    this.slidePenaltyAt = 0;
    this.slideLate = M.SLIDE_FRICTION_LATE;
    this.wallT = 99;
    this.wallNx = 0;
    this.wallNz = 0;
    this.wallBox = null;
    this.lastWallBox = undefined;
    this.mantle = null;
    this.mantleCd = 0;
    this.crouchTap = 99;
    this.sprint = 0;
    this.hurtT = 99;
    this.recentSpeed = 0;
    this.hops = 0;
    this.wx = 0;
    this.wz = 0;
    this.hasInput = false;
    this.inp = null;
    // Aaron's anchor line (abilities.js: anchor): the point it is bitten into and its length,
    // { x, y, z, len, tank }, or null; `tank` is the gear's steam, { steam }. While it is on, Dash
    // vents steam: `venting` is true while the jet is on, `ventHold` how long Dash has been held.
    this.tether = null;
    this.venting = false;
    this.ventHold = 0;
    // Coil's stilts: whether crouch has them planted, how far the springs are wound (0..1), and
    // how long they have been on the ground since she last came down on it
    this.planted = false;
    this.wind = 0;
    this.contactT = 0;
    // the share of the soft speed cap's drag the hero feels in the air; Hush throwing her dummy
    // lowers it (natter.js), and it is back to 1 as soon as she stands on the ground
    this.airDrag = 1;
  }

  teleport(x, y, z) {
    this.pos.x = this.prevPos.x = x;
    this.pos.y = this.prevPos.y = y;
    this.pos.z = this.prevPos.z = z;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.mantle = null;
    this.dashT = -1;
    this.tether = null; // a line does not reach across a teleport
    this.venting = false;
  }

  /**
   * Hush swaps places with her dummy (natter.js): she is at (x, y, z) at once and still going
   * exactly as she was, sliding if she was sliding and falling if she was falling (natter.js then
   * adds a little speed, NATTER.BOOST, the way the camera faces). With `wall`
   * ({ nx, nz, box }: the face he was stuck to) she arrives on that wall with a fresh wall jump.
   */
  swapTo(x, y, z, wall = null) {
    this.pos.x = this.prevPos.x = x;
    this.pos.y = this.prevPos.y = y;
    this.pos.z = this.prevPos.z = z;
    this.mantle = null;
    this.dashT = -1;
    this.dashJumpWindow = false;
    this.tether = null;
    this.venting = false;
    if (wall) {
      this.leaveGround();
      this.wallNx = wall.nx;
      this.wallNz = wall.nz;
      this.wallBox = wall.box || null;
      this.wallT = 0;
      this.wallJumps = 0;
      this.fatigue = 0;
      this.lastWallBox = undefined;
    }
  }

  /**
   * Coil comes down on an enemy (stomp.js): she is thrown back up at `vy` m/s with all her speed
   * along the ground, and gets her air jump and air dash back.
   */
  bounce(vy) {
    this.vel.y = vy;
    this.leaveGround();
    this.slamming = false;
    this.dashT = -1;
    this.dashJumpWindow = false;
    this.airJumpsUsed = 0;
    this.airDashesUsed = 0;
    this.downDashUsed = 0;
    this.wallJumps = 0;
    this.fatigue = 0;
    this.lastWallBox = undefined;
  }

  get hspeed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  emit(type, data) {
    const e = data || {};
    e.type = type;
    this.events.push(e);
  }

  /**
   * Advance one fixed tick.
   * inp: { mx, mz, yaw, pitch, jump, jumpPressed, crouch, crouchPressed, dash, dashPressed, autoHop }
   * mz = +1 is forward, mx = +1 is right. yaw 0 looks down -Z; pitch is the camera's (+ looks up).
   * `dash` (held) and `pitch` only matter on the anchor line.
   */
  step(dt, inp) {
    const p = this.pos;
    const v = this.vel;
    this.inp = inp;
    this.prevPos.x = p.x;
    this.prevPos.y = p.y;
    this.prevPos.z = p.z;

    // ---- timers
    this.jumpBuffer = inp.jumpPressed ? M.JUMP_BUFFER : this.jumpBuffer - dt;
    this.fatigue -= dt;
    this.wallT += dt;
    this.hurtT += dt;
    this.crouchTap += dt;
    this.mantleCd -= dt;
    this.sinceDashJump += dt;
    this.sinceDash += dt;
    this.surfing = false;
    this.wallSliding = false;
    const smax = this.mods.staminaMax;
    if (this.stamina < smax) this.stamina = Math.min(smax, this.stamina + (dt * this.mods.staminaRegen) / M.STAMINA_REGEN);
    else this.stamina = smax;

    // ---- wish direction from camera yaw
    const sy = Math.sin(inp.yaw);
    const cy = Math.cos(inp.yaw);
    const fx = -sy;
    const fz = -cy;
    const rx = cy;
    const rz = -sy;
    let wx = fx * inp.mz + rx * inp.mx;
    let wz = fz * inp.mz + rz * inp.mx;
    const wl = Math.hypot(wx, wz);
    const hasInput = wl > 0.01;
    if (hasInput) {
      wx /= wl;
      wz /= wl;
    }
    this.wx = wx;
    this.wz = wz;
    this.hasInput = hasInput;

    if (this.mantle) {
      this.stepMantle(dt, inp);
      this.post(dt);
      return;
    }

    // ---- down dash: double tap crouch in the air
    if (inp.crouchPressed) {
      if (!this.onGround && this.crouchTap < M.DOUBLE_TAP) this.tryDownDash();
      this.crouchTap = 0;
    }

    // on the anchor line Dash vents steam instead, and a dash already under way gives way to the line
    if (this.tether && this.dashT >= 0) {
      this.dashT = -1;
      this.dashJumpWindow = false;
    }
    if (inp.dashPressed && this.dashT < 0) {
      if (this.tether) this.vent(inp, 0);
      else this.tryDash(wx, wz, hasInput, fx, fz);
    }

    this.handleJump(inp, wx, wz, hasInput, dt);

    if (this.dashT >= 0) {
      this.stepDash(dt, inp);
    } else {
      this.updateCrouch(inp);
      const run = (this.crouching && !this.sliding ? M.CROUCH_SPEED : M.RUN_SPEED + this.sprint) * this.mods.speed;
      if (this.onGround) {
        if (this.sliding) {
          this.slidePhysics(dt, wx, wz, hasInput);
        } else if (this.planted) {
          // Coil's stilts planted: she stops short and stands there winding the springs
          this.friction(dt * S.PLANT_FRICTION);
          this.wind = Math.min(1, this.wind + dt / S.WIND);
        } else {
          this.friction(dt);
          if (hasInput) this.accelerate(wx, wz, run * this.mods.groundSpeed, M.GROUND_ACCEL, dt);
        }
      } else {
        if (hasInput) this.airMove(wx, wz, run, dt);
        v.y -= M.GRAVITY * dt;
        // wall slide: pressing into a wall you are touching slows the fall
        if (this.wallT < 0.06 && hasInput && -(wx * this.wallNx + wz * this.wallNz) > 0.3 && v.y < -M.WALL_SLIDE_FALL) {
          v.y = -M.WALL_SLIDE_FALL;
          this.wallSliding = true;
        }
      }
    }

    // ---- the anchor line pulls (it starts later on the line, and later for Kai)
    if (this.tether) this.stepTether(dt, inp);
    else this.venting = false;

    // ---- soft speed cap (it starts later for Kai, and bites less in the air after Hush's throw)
    const hs = Math.hypot(v.x, v.z);
    const drag = this.tether ? Math.max(this.mods.dragStart, T.DRAG_START) : this.mods.dragStart;
    if (hs > drag) {
      const over = hs - drag;
      const dk = M.DRAG_K * (this.onGround ? 1 : this.airDrag);
      const k = Math.max(0, hs - dk * over * over * dt) / hs;
      v.x *= k;
      v.z *= k;
    }

    if (this.onGround) v.y = this.slopeVy();
    this.moveAndCollide(dt);
    this.post(dt);
  }

  post(dt) {
    const hs = this.hspeed;
    this.recentSpeed = Math.max(hs, this.recentSpeed - 40 * dt);
    if (this.onGround) {
      this.groundTime += dt;
      this.airTime = 0;
      this.airDrag = 1;
    } else {
      this.airTime += dt;
    }
    // sprint builds while running unhurt, like Deadlock's out-of-combat sprint
    if (this.hurtT < M.SPRINT_DELAY) this.sprint = 0;
    else if (this.hasInput && !this.crouching) this.sprint = Math.min(M.SPRINT_BONUS, this.sprint + M.SPRINT_BUILD * dt);
    else if (this.onGround && !this.sliding) this.sprint = Math.max(0, this.sprint - 4 * dt);
    this.checkPads();
  }

  slopeVy() {
    const n = this.groundN;
    return -(n.x * this.vel.x + n.z * this.vel.z) / n.y;
  }

  // ------------------------------------------------------------ Source core

  /** PM_Friction */
  friction(dt) {
    const v = this.vel;
    const sp = Math.hypot(v.x, v.z);
    if (sp < 0.02) {
      v.x = v.z = 0;
      return;
    }
    const control = sp < M.STOP_SPEED ? M.STOP_SPEED : sp;
    const ns = Math.max(0, sp - control * M.FRICTION * dt) / sp;
    v.x *= ns;
    v.z *= ns;
  }

  /** PM_Accelerate */
  accelerate(wx, wz, wishspeed, accel, dt) {
    const v = this.vel;
    const cur = v.x * wx + v.z * wz;
    const add = wishspeed - cur;
    if (add <= 0) return;
    let a = accel * dt * wishspeed;
    if (a > add) a = add;
    v.x += a * wx;
    v.z += a * wz;
  }

  /**
   * PM_AirAccelerate. The wish speed used for the "how much may I add" test is clamped to 30 hu/s,
   * but the acceleration itself still scales with the full wish speed. Holding a strafe key and
   * turning the camera the same way keeps (velocity . wishdir) below the clamp, so every tick adds
   * a sliver of speed at right angles to travel: that is air strafing.
   */
  airMove(wx, wz, wishspeed, dt) {
    const v = this.vel;
    const hs = Math.hypot(v.x, v.z);
    // [DL] air control is stronger below 450 hu/s and weaker above; blended over a few m/s
    const fast = clamp((hs - M.AIR_FAST_SPEED) / 4, 0, 1);
    const accel = M.AIR_ACCEL * lerp(1, M.AIR_FAST_SCALE, fast) * this.mods.airAccel;
    const cur = v.x * wx + v.z * wz;
    const add = M.AIR_WISH_CAP - cur;
    if (add > 0) {
      let a = accel * wishspeed * dt;
      if (a > add) a = add;
      v.x += a * wx;
      v.z += a * wz;
    }
    // low speed assist so a standing jump is steerable; never pushes past run speed
    if (hs < wishspeed) {
      const cap = wishspeed * 0.62;
      const add2 = cap - (v.x * wx + v.z * wz);
      if (add2 > 0) {
        const a2 = Math.min(add2, 14 * dt);
        v.x += a2 * wx;
        v.z += a2 * wz;
        const ns = Math.hypot(v.x, v.z);
        const lim = Math.max(hs, wishspeed);
        if (ns > lim) {
          v.x *= lim / ns;
          v.z *= lim / ns;
        }
      }
    }
  }

  // ------------------------------------------------------------ jumping

  handleJump(inp, wx, wz, hasInput, dt = 0) {
    const v = this.vel;
    // --- dash jump: only inside the timing window of a grounded dash
    if (this.dashT >= 0 && !this.dashAir) {
      const open = this.dashT >= M.DASH_JUMP_OPEN && this.dashT <= M.DASH_JUMP_CLOSE;
      if (inp.jumpPressed || (this.dashJumpQueued && open)) {
        if (open && !this.dashJumpLocked && this.stamina >= M.DASH_JUMP_COST) {
          this.dashJumpQueued = false;
          this.stamina -= M.DASH_JUMP_COST;
          let dx = this.dashDx;
          let dz = this.dashDz;
          if (hasInput && dx * wx + dz * wz > 0) {
            dx += wx;
            dz += wz;
            const l = Math.hypot(dx, dz);
            dx /= l;
            dz /= l;
          }
          const sp = Math.max(M.DASH_JUMP_SPEED, this.dashPre);
          v.x = dx * sp;
          v.z = dz * sp;
          v.y = M.DASH_JUMP_VY * this.mods.jump;
          this.dashT = -1;
          this.dashJumpWindow = false;
          this.onGround = false;
          this.jumped = true;
          this.jumpBuffer = 0;
          this.airTime = M.COYOTE;
          this.sinceDashJump = 0;
          this.sliding = false;
          this.emit('dashjump');
        } else if (this.dashT >= M.DASH_JUMP_OPEN - M.DASH_JUMP_EARLY && this.dashT < M.DASH_JUMP_OPEN && !this.dashJumpLocked) {
          this.dashJumpQueued = true; // a hair early: hold it until the window opens
          this.jumpBuffer = 0;
        } else if (this.dashT < M.DASH_JUMP_OPEN) {
          this.dashJumpLocked = true; // [DL] mistimed: locked out for the rest of this dash
          this.dashJumpQueued = false;
          this.jumpBuffer = 0;
          this.emit('denied');
        }
      }
      return;
    }
    if (this.dashT >= 0 && this.dashAir && inp.jumpPressed) this.dashT = -1; // dash cancel

    const canGround = this.onGround || (this.airTime < M.COYOTE && !this.jumped);
    if (canGround) {
      if (this.mods.stilts && this.onGround) this.stiltJump(inp, wx, wz, hasInput, dt);
      else if (this.jumpBuffer > 0 || (inp.autoHop && inp.jump)) this.groundJump();
      return;
    }
    if (!inp.jumpPressed) return;

    // --- wall jump first: it is cheaper than an air jump
    if (this.findWall() && (this.wallJumps === 0 || this.stamina >= M.WALL_JUMP_COST)) {
      this.wallJump(wx, wz, hasInput);
      return;
    }
    if (this.airJumpsUsed < this.mods.airJumps && this.stamina >= M.AIR_JUMP_COST) {
      this.stamina -= M.AIR_JUMP_COST;
      this.airJumpsUsed++;
      v.y = M.AIR_JUMP_SPEED * this.mods.jump;
      if (hasInput) {
        // steer toward input without ever losing speed: raise the part of the velocity that lies
        // along the input to run speed, then restore the speed carried into the jump. Already
        // moving that way: untouched. Strafe key held: a small turn. Holding back: a reversal.
        const run = M.RUN_SPEED * this.mods.speed;
        const add = run - (v.x * wx + v.z * wz);
        if (add > 0) {
          const hs = Math.hypot(v.x, v.z);
          v.x += add * wx;
          v.z += add * wz;
          const k = Math.max(hs, run) / Math.hypot(v.x, v.z);
          v.x *= k;
          v.z *= k;
        }
      }
      this.jumpBuffer = 0;
      this.slamming = false;
      this.emit('airjump');
    } else {
      this.emit('denied');
    }
  }

  groundJump() {
    const v = this.vel;
    const wasSliding = this.sliding;
    const lift = this.onGround ? Math.max(0, this.slopeVy()) * 0.6 : 0; // ramps add height
    v.y = M.JUMP_SPEED * this.mods.jump + lift;
    this.hops = this.onGround && this.groundTime < 0.12 ? this.hops + 1 : 0;
    this.onGround = false;
    this.jumped = true;
    this.jumpBuffer = 0;
    this.airTime = M.COYOTE;
    this.sliding = false;
    this.emit('jump', { slide: wasSliding, hops: this.hops });
  }

  /**
   * Coil on the ground on her stilts. Planted (crouch held), a jump launches her, higher the
   * further the springs are wound. Otherwise the springs stay down for STILTS.CONTACT, and then
   * throw her off the ground: in a jump if one is pressed or held, in a low bounce if not.
   */
  stiltJump(inp, wx, wz, hasInput, dt) {
    if (inp.crouch) {
      if (this.jumpBuffer > 0) this.launch(wx, wz, hasInput);
      return;
    }
    this.contactT += dt;
    if (this.contactT < S.CONTACT) return;
    if (this.jumpBuffer > 0 || (inp.autoHop && inp.jump)) this.groundJump();
    else this.hop();
  }

  /** The stilts' own bounce off the ground: low, and kept up whatever the keys say. */
  hop() {
    const lift = Math.max(0, this.slopeVy()) * 0.6; // a ramp throws her higher, as it does a jump
    this.vel.y = S.HOP * this.mods.jump + lift;
    this.leaveGround();
    this.jumpBuffer = 0;
    this.emit('bounce');
  }

  /** A jump out of planted stilts: as high as a jump with the springs slack, as a bounce pad wound all the way. */
  launch(wx, wz, hasInput) {
    const v = this.vel;
    const k = this.wind;
    v.y = lerp(M.JUMP_SPEED, S.LAUNCH, k) * this.mods.jump;
    if (hasInput) {
      const add = M.RUN_SPEED * this.mods.speed * S.LAUNCH_DRIFT;
      v.x += wx * add;
      v.z += wz * add;
    }
    this.wind = 0;
    this.planted = false;
    this.leaveGround();
    this.jumpBuffer = 0;
    this.emit('launch', { k });
  }

  findWall() {
    if (this.wallT < 0.12 && (this.wallNx !== 0 || this.wallNz !== 0)) return true;
    const p = this.pos;
    if (this.world.probeWall(p.x, p.z, M.RADIUS, p.y, p.y + this.height, M.WALL_PROBE, this.hit)) {
      this.wallNx = this.hit.nx;
      this.wallNz = this.hit.nz;
      this.wallBox = this.hit.box;
      return true;
    }
    return false;
  }

  wallJump(wx, wz, hasInput) {
    const v = this.vel;
    const nx = this.wallNx;
    const nz = this.wallNz;
    if (this.wallJumps > 0) this.stamina -= M.WALL_JUMP_COST;
    this.wallJumps++;
    // [DL] a wall jump inside the 1.25 s fatigue window is weakened. Deviation: here fatigue only
    // bites when you re-use the same wall, so zig-zagging up a chimney between two walls stays strong.
    const sameWall = this.wallBox === this.lastWallBox;
    const fat = (this.fatigue > 0 && sameWall ? M.WALL_FATIGUE_MUL : 1) * this.mods.jump;
    this.fatigue = M.WALL_FATIGUE;
    this.lastWallBox = this.wallBox;
    // Deviation from Deadlock: a wall jump keeps your forward momentum. Only the push off the wall
    // is new; the speed you carry along the wall (vt, along the tangent tx, tz) is kept.
    const tx = -nz;
    const tz = nx;
    const vt = v.x * tx + v.z * tz;
    const toward = hasInput ? -(wx * nx + wz * nz) : 0;
    let up = false;
    if (toward > 0.5) {
      // [DL] holding toward the wall: climb. High vertical, a small push off the wall.
      v.x = nx * M.WALL_UP_PUSH + tx * vt;
      v.z = nz * M.WALL_UP_PUSH + tz * vt;
      v.y = M.WALL_UP_VY * fat;
      up = true;
    } else {
      // [DL] any other input: kick away. High horizontal, low vertical, steered by input.
      let dx = nx;
      let dz = nz;
      if (hasInput) {
        dx = nx * 0.8 + wx * 0.75;
        dz = nz * 0.8 + wz * 0.75;
        let l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        const out = dx * nx + dz * nz;
        if (out < 0.3) {
          dx += nx * (0.3 - out);
          dz += nz * (0.3 - out);
          l = Math.hypot(dx, dz) || 1;
          dx /= l;
          dz /= l;
        }
      }
      // The wall stopped only the part of your speed that went into it (recentSpeed still holds
      // your speed from before the hit), so the kick pays that part back. Paying it out of all of
      // recentSpeed would count the kept speed twice, and a chimney zig-zag would gain every jump.
      const into = Math.sqrt(Math.max(0, this.recentSpeed * this.recentSpeed - vt * vt));
      const sp = Math.min(26, Math.max(M.WALL_OUT_SPEED, into * M.WALL_OUT_KEEP));
      const kn = (dx * nx + dz * nz) * sp; // the kick's part off the wall
      const kt = (dx * tx + dz * tz) * sp; // the kick's own part along the wall
      // Along the wall: steering back against your travel adds to it, so it brakes you (and turns
      // you round only if you were slow). Steering the same way gives the larger of the two, not
      // their sum, so kicks cannot build speed.
      const along = kt * vt < 0 ? vt + kt : Math.abs(kt) > Math.abs(vt) ? kt : vt;
      v.x = nx * kn + tx * along;
      v.z = nz * kn + tz * along;
      v.y = M.WALL_OUT_VY * fat;
    }
    this.dashT = -1;
    this.jumpBuffer = 0;
    this.wallT = 99;
    this.slamming = false;
    this.emit('walljump', { nx, nz, up, count: this.wallJumps });
  }

  // ------------------------------------------------------------ dashing

  tryDash(wx, wz, hasInput, fx, fz) {
    const v = this.vel;
    if (this.stamina < M.DASH_COST) {
      this.emit('denied');
      return;
    }
    const hs = Math.hypot(v.x, v.z);
    if (this.onGround) {
      this.dashAir = false;
      this.dashDur = M.DASH_TIME;
      this.dashSpeed = Math.max((M.DASH_DIST * this.mods.dashDist) / M.DASH_TIME, hs);
    } else {
      if (this.airDashesUsed >= this.mods.airDashes) {
        this.emit('denied');
        return;
      }
      this.airDashesUsed++;
      this.dashAir = true;
      this.dashDur = M.AIR_DASH_TIME;
      this.dashSpeed = Math.max((M.AIR_DASH_DIST * this.mods.dashDist) / M.AIR_DASH_TIME, hs * 0.9);
      v.y = clamp(v.y, -1, 2);
      this.slamming = false;
    }
    this.stamina -= M.DASH_COST;
    this.dashT = 0;
    this.dashPre = hs;
    this.dashDx = hasInput ? wx : fx;
    this.dashDz = hasInput ? wz : fz;
    this.dashJumpLocked = false;
    this.dashJumpQueued = false;
    this.sliding = false;
    this.sinceDash = 0;
    this.emit(this.dashAir ? 'airdash' : 'dash', { dx: this.dashDx, dz: this.dashDz });
  }

  stepDash(dt, inp) {
    const v = this.vel;
    this.dashT += dt;
    v.x = this.dashDx * this.dashSpeed;
    v.z = this.dashDz * this.dashSpeed;
    if (this.dashAir) v.y -= M.GRAVITY * M.AIR_DASH_GRAVITY * dt;
    else if (!this.onGround) v.y -= M.GRAVITY * dt;
    this.dashJumpWindow =
      !this.dashAir && !this.dashJumpLocked && this.dashT >= M.DASH_JUMP_OPEN && this.dashT <= M.DASH_JUMP_CLOSE && this.stamina >= M.DASH_JUMP_COST;
    if (this.dashT >= this.dashDur) this.endDash(inp);
  }

  endDash(inp) {
    const v = this.vel;
    const run = M.RUN_SPEED * this.mods.speed;
    const wasAir = this.dashAir;
    this.dashT = -1;
    this.dashJumpWindow = false;
    let exit;
    if (wasAir) {
      exit = clamp(this.dashPre * 0.85, run * 1.2, this.dashSpeed);
    } else if (inp.crouch && this.onGround && !this.mods.stilts) {
      // dash slide: crouch through the end of a dash to carry its speed into a slide
      exit = this.dashSpeed;
      this.startSlide(M.SLIDE_DELAY_DASH, M.SLIDE_FRICTION_LATE_DASH);
    } else {
      exit = Math.max(run * M.DASH_EXIT_MUL, Math.min(this.dashPre, this.dashSpeed));
    }
    v.x = this.dashDx * exit;
    v.z = this.dashDz * exit;
  }

  tryDownDash() {
    if (this.onGround || this.downDashUsed >= this.mods.airDashes || this.stamina < M.DOWN_DASH_COST) return;
    this.stamina -= M.DOWN_DASH_COST;
    this.downDashUsed++;
    this.dashT = -1;
    this.vel.y = -M.DOWN_DASH_SPEED;
    this.vel.x *= 0.75;
    this.vel.z *= 0.75;
    this.slamming = true;
    this.emit('downdash');
  }

  // ------------------------------------------------------------ crouch / slide

  startSlide(delay, late) {
    if (!this.sliding) this.emit('slide');
    this.sliding = true;
    this.crouching = true;
    this.slideT = 0;
    this.slidePenaltyAt = delay;
    this.slideLate = late;
  }

  updateCrouch(inp) {
    if (this.mods.stilts) {
      // on stilts there is no crouching and no sliding: crouch on the ground plants them, and
      // letting go of it lets go of the springs
      this.sliding = false;
      this.crouching = false;
      this.height = M.HEIGHT;
      this.planted = !!inp.crouch && this.onGround;
      if (!this.planted) this.wind = 0;
      return;
    }
    const want = inp.crouch;
    if (this.onGround) {
      const v = this.vel;
      const n = this.groundN;
      const hs = Math.hypot(v.x, v.z);
      const onRamp = n.y < M.SLIDE_SLOPE_NY;
      if (want && !this.sliding) {
        if (hs >= M.SLIDE_MIN_SPEED || onRamp) {
          const landed = this.groundTime < 0.06;
          const late =
            this.sinceDashJump < 2.5 ? M.SLIDE_FRICTION_LATE_DASHJUMP : this.sinceDash < 1.2 ? M.SLIDE_FRICTION_LATE_DASH : M.SLIDE_FRICTION_LATE;
          this.startSlide(landed ? M.SLIDE_DELAY_LAND : M.SLIDE_DELAY_RUN, late);
        }
      } else if (this.sliding) {
        if (!want || (hs < M.SLIDE_END_SPEED && !onRamp)) this.sliding = false;
      }
    } else {
      this.sliding = false;
    }
    if (want || this.sliding) {
      this.crouching = true;
    } else if (this.crouching) {
      // only stand up when there is headroom
      const p = this.pos;
      if (this.world.ceilingAt(p.x, p.z, M.RADIUS, p.y + M.CROUCH_HEIGHT) >= p.y + M.HEIGHT) this.crouching = false;
    }
    this.height = this.crouching ? M.CROUCH_HEIGHT : M.HEIGHT;
  }

  slidePhysics(dt, wx, wz, hasInput) {
    const v = this.vel;
    const n = this.groundN;
    this.slideT += dt;
    if (n.y < M.SLIDE_SLOPE_NY) {
      // gravity projected onto the slope, horizontal part. Downhill slides speed up, uphill ones die.
      let gx = M.GRAVITY * n.y * n.x;
      let gz = M.GRAVITY * n.y * n.z;
      // Kai feels only part of the pull back up a hill (`uphill`); the pull down it, and round
      // toward downhill across it, he feels like anyone
      const hs = Math.hypot(v.x, v.z);
      if (this.mods.uphill !== 1 && hs > 0.01) {
        const ux = v.x / hs;
        const uz = v.z / hs;
        const back = gx * ux + gz * uz;
        if (back < 0) {
          gx -= back * (1 - this.mods.uphill) * ux;
          gz -= back * (1 - this.mods.uphill) * uz;
        }
      }
      v.x += gx * dt;
      v.z += gz * dt;
      // [DL] slopes keep resetting the friction penalty timer to 0.6 s
      this.slidePenaltyAt = Math.max(this.slidePenaltyAt, this.slideT + M.SLIDE_DELAY_RUN);
    }
    const f = (this.slideT < this.slidePenaltyAt ? M.SLIDE_FRICTION : this.slideLate) * M.SLIDE_DRAG * this.mods.slideFriction;
    const sp = Math.hypot(v.x, v.z);
    // a hero who glides (Kai) loses nothing to it while faster than his `freeSlide`
    const free = this.mods.freeSlide > 0 && sp > this.mods.freeSlide;
    if (sp > 0.01 && !free) {
      const ns = Math.max(0, sp - sp * f * dt) / sp;
      v.x *= ns;
      v.z *= ns;
    }
    // carving: same clamp trick as the air, so a slide can be steered and even gain a little
    if (hasInput) {
      const cur = v.x * wx + v.z * wz;
      const add = M.AIR_WISH_CAP - cur;
      if (add > 0) {
        const a = Math.min(add, M.AIR_ACCEL * M.SLIDE_STEER * M.RUN_SPEED * dt);
        v.x += a * wx;
        v.z += a * wz;
      }
    }
  }

  // ------------------------------------------------------------ the anchor line (Aaron)

  /**
   * The anchor has bitten at (x, y, z): the line is on, as long as it is now, and yanks the hero
   * toward it. The gear catches him, so his air jump and air dash come back as after a landing.
   * `tank` is the steam ({ steam }) that Dash vents while the line is on.
   */
  hook(x, y, z, tank) {
    const p = this.pos;
    const v = this.vel;
    const dx = this.world.wrapDx(x - p.x);
    const dy = y - (p.y + T.AT);
    const dz = z - p.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    this.tether = { x, y, z, len: d, d, tank };
    this.dashT = -1;
    this.dashJumpWindow = false;
    this.slamming = false;
    this.airJumpsUsed = 0;
    this.airDashesUsed = 0;
    this.downDashUsed = 0;
    this.ventHold = 0;
    const vin = (v.x * dx + v.y * dy + v.z * dz) / d;
    if (vin < T.YANK) {
      const a = (T.YANK - vin) / d;
      v.x += a * dx;
      v.y += a * dy;
      v.z += a * dz;
    }
    if (this.onGround && dy / d > T.LIFT) this.leaveGround();
  }

  /** Let go of the line, keeping every bit of speed it gave. False if there was none. */
  unhook() {
    if (!this.tether) return false;
    this.tether = null;
    this.venting = false;
    this.ventHold = 0;
    return true;
  }

  leaveGround() {
    this.onGround = false;
    this.airTime = M.COYOTE;
    this.jumped = true;
    this.sliding = false;
  }

  /**
   * One tick on the line. It is a rope: it never pushes, only pulls, so the hero swings round the
   * anchor and closer to it but never further away. The part of his velocity carrying him past the
   * line's length goes, and a little more takes up any stretch. The line takes in its own slack,
   * so it is never longer than he is from the anchor, and it winds in on its own, pulling him
   * toward the anchor, down to T.MIN.
   */
  stepTether(dt, inp) {
    const t = this.tether;
    const v = this.vel;
    t.len = Math.min(t.len, Math.max(this.lineD(), T.MIN));
    t.len = Math.max(Math.min(t.len, T.MIN), t.len - T.REEL * dt);
    // Dash held on past its burst: a steady jet of steam
    if (inp.dash) {
      this.ventHold += dt;
      if (this.ventHold >= T.JET_DELAY) this.vent(inp, dt);
    } else {
      this.ventHold = 0;
      this.venting = false;
    }
    this.pull(dt);
    // winding the line in speeds a swing up; this is as fast as it gets
    const sp = Math.hypot(v.x, v.y, v.z);
    if (sp > T.MAX_SPEED) {
      const k = T.MAX_SPEED / sp;
      v.x *= k;
      v.y *= k;
      v.z *= k;
    }
  }

  /** How far the gear, where the line leaves the hero, is from the anchor. */
  lineD() {
    const t = this.tether;
    const p = this.pos;
    return Math.hypot(this.world.wrapDx(t.x - p.x), t.y - (p.y + T.AT), t.z - p.z);
  }

  /** The line pulling, if it is taut: see stepTether. */
  pull(dt) {
    const t = this.tether;
    const p = this.pos;
    const v = this.vel;
    const dx = this.world.wrapDx(t.x - p.x);
    const dy = t.y - (p.y + T.AT);
    const dz = t.z - p.z;
    const d = Math.hypot(dx, dy, dz);
    t.d = d;
    if (d < 1e-3 || d <= t.len) return; // slack: he moves as he would without it
    const ux = dx / d;
    const uy = dy / d;
    const uz = dz / d;
    let vin = v.x * ux + v.y * uy + v.z * uz;
    // hanging there, the swing dies away a little at a time (not while he drives it with steam)
    if (!this.onGround && !this.venting) {
      const k = 1 - T.SWING_DAMP * dt;
      v.x = v.x * k + vin * ux * (1 - k);
      v.y = v.y * k + vin * uy * (1 - k);
      v.z = v.z * k + vin * uz * (1 - k);
    }
    const want = Math.min((d - t.len) / T.SNAP, T.PULL_MAX);
    if (vin < want) {
      vin = want - vin;
      v.x += vin * ux;
      v.y += vin * uy;
      v.z += vin * uz;
    }
    if (this.onGround && uy > T.LIFT) this.leaveGround();
  }

  /**
   * Vent steam from the gear: with dt 0 the burst of a press of Dash, otherwise dt seconds of the
   * jet. It drives the hero the way he steers: forward is where the camera looks, tipped up or
   * down with it; with no keys held, on along the way he is already going. False if the tank
   * cannot pay for it.
   */
  vent(inp, dt) {
    const tank = this.tether.tank;
    const burst = dt === 0;
    const cost = burst ? T.BURST_COST : T.JET_COST * dt;
    if (!tank || tank.steam < cost) {
      if (burst) this.emit('denied');
      this.venting = false;
      return false;
    }
    tank.steam -= cost;
    const v = this.vel;
    const pitch = inp.pitch || 0;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const sy = Math.sin(inp.yaw);
    const cy = Math.cos(inp.yaw);
    let x;
    let y;
    let z;
    if (inp.mx || inp.mz) {
      x = -sy * cp * inp.mz + cy * inp.mx;
      y = sp * inp.mz;
      z = -cy * cp * inp.mz - sy * inp.mx;
    } else if (Math.hypot(v.x, v.y, v.z) > 2) {
      x = v.x;
      y = v.y;
      z = v.z;
    } else {
      x = -sy * cp;
      y = sp;
      z = -cy * cp;
    }
    const l = Math.hypot(x, y, z) || 1;
    const add = (burst ? T.BURST : T.JET * dt) / l;
    v.x += x * add;
    v.y += y * add;
    v.z += z * add;
    if (this.onGround && y / l > 0.2) this.leaveGround();
    if (burst) {
      this.ventHold = 0;
      this.emit('vent', { dx: x / l, dy: y / l, dz: z / l });
    } else this.venting = true;
    return true;
  }

  // ------------------------------------------------------------ mantle

  tryMantle(nx, nz, box) {
    if (this.mantleCd > 0 || !box || !this.hasInput) return false;
    const p = this.pos;
    const push = -(this.wx * nx + this.wz * nz);
    if (push < 0.35) return false;
    const h = box.maxY - p.y;
    if (h < M.MANTLE_MIN || h > M.MANTLE_MAX || this.vel.y < -14) return false;
    const inset = M.RADIUS + 0.3;
    const tx = clamp(p.x - nx * inset, box.minX + 0.05, box.maxX - 0.05);
    const tz = clamp(p.z - nz * inset, box.minZ + 0.05, box.maxZ - 0.05);
    const ty = box.maxY;
    const w = this.world;
    if (!w.isClear(tx, ty, tz, M.RADIUS, M.CROUCH_HEIGHT, box)) return false;
    if (w.ceilingAt(p.x, p.z, M.RADIUS, p.y + this.height) < ty + M.CROUCH_HEIGHT) return false;
    this.mantle = {
      sx: p.x,
      sy: p.y,
      sz: p.z,
      tx,
      ty,
      tz,
      nx,
      nz,
      t: 0,
      dur: lerp(M.MANTLE_TIME_MIN, M.MANTLE_TIME_MAX, clamp((h - M.MANTLE_MIN) / (M.MANTLE_MAX - M.MANTLE_MIN), 0, 1)),
      speed: this.recentSpeed,
      jumpAt: -1,
    };
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.dashT = -1;
    this.sliding = false;
    this.slamming = false;
    this.emit('mantle', { h });
    return true;
  }

  stepMantle(dt, inp) {
    const m = this.mantle;
    const p = this.pos;
    const v = this.vel;
    m.t += dt;
    if (inp.jumpPressed) m.jumpAt = m.t;
    const k = clamp(m.t / m.dur, 0, 1);
    const up = smooth(clamp(k / 0.75, 0, 1));
    const fwd = smooth(clamp((k - 0.45) / 0.55, 0, 1));
    p.y = lerp(m.sy, m.ty, up);
    p.x = lerp(m.sx, m.tx, fwd);
    p.z = lerp(m.sz, m.tz, fwd);
    if (k < 1) return;

    this.mantle = null;
    this.mantleCd = 0.15;
    this.onGround = true;
    this.groundN.x = 0;
    this.groundN.y = 1;
    this.groundN.z = 0;
    this.groundTime = 0;
    this.contactT = 0;
    this.resetAir();
    const dx = -m.nx;
    const dz = -m.nz;
    const run = M.RUN_SPEED * this.mods.speed;
    if (m.jumpAt >= 0 && m.dur - m.jumpAt <= M.SUPERGLIDE_WINDOW) {
      // superglide: jump on the last frames of the climb to leave with a burst
      const sp = Math.max(M.SUPERGLIDE_SPEED, m.speed * 1.1);
      v.x = dx * sp;
      v.z = dz * sp;
      v.y = M.SUPERGLIDE_VY;
      this.onGround = false;
      this.jumped = true;
      this.airTime = M.COYOTE;
      this.jumpBuffer = 0;
      this.emit('superglide');
    } else if (inp.crouch && !this.mods.stilts) {
      // [DL] mantle glide: hold crouch while mantling to slide off the top
      const sp = Math.max(M.MANTLE_GLIDE_SPEED, m.speed);
      v.x = dx * sp;
      v.z = dz * sp;
      v.y = 0;
      this.startSlide(M.SLIDE_DELAY_MANTLE, M.SLIDE_FRICTION_LATE);
      this.emit('mantleglide');
    } else {
      const sp = clamp(m.speed, 3, run);
      v.x = dx * sp;
      v.z = dz * sp;
      v.y = 0;
    }
  }

  // ------------------------------------------------------------ collision

  resetAir() {
    this.airJumpsUsed = 0;
    this.airDashesUsed = 0;
    this.downDashUsed = 0;
    this.wallJumps = 0;
    this.fatigue = 0;
    this.lastWallBox = undefined;
    this.jumped = false;
  }

  land(n, sup) {
    const v = this.vel;
    const impact = -v.y;
    this.pos.y = sup;
    this.onGround = true;
    this.groundN.x = n.x;
    this.groundN.y = n.y;
    this.groundN.z = n.z;
    if (this.inp && this.inp.crouch && !this.mods.stilts) {
      // slide landing: keep the part of the fall that points along the slope (ClipVelocity)
      const vn = v.x * n.x + v.y * n.y + v.z * n.z;
      if (vn < 0) {
        v.x -= n.x * vn;
        v.z -= n.z * vn;
      }
    }
    v.y = 0;
    if (this.airTime > 0.12 || impact > 4) this.emit('land', { impact, slam: this.slamming });
    this.slamming = false;
    this.groundTime = 0;
    this.contactT = 0;
    this.resetAir();
  }

  surf(n, sup, gap) {
    const v = this.vel;
    if (gap < 0) this.pos.y = sup;
    const vn = v.x * n.x + v.y * n.y + v.z * n.z;
    if (vn < 0) {
      v.x -= n.x * vn;
      v.y -= n.y * vn;
      v.z -= n.z * vn;
    }
    this.onGround = false;
    this.surfing = true;
    const hl = Math.hypot(n.x, n.z) || 1;
    this.wallNx = n.x / hl;
    this.wallNz = n.z / hl;
    this.wallBox = null;
    this.wallT = 0;
  }

  moveAndCollide(dt) {
    const w = this.world;
    const p = this.pos;
    const v = this.vel;
    const R = M.RADIUS;
    const dist = Math.hypot(v.x, v.y, v.z) * dt;
    const steps = Math.max(1, Math.ceil(dist / 0.25));
    const sdt = dt / steps;
    const hit = this.hit;
    for (let s = 0; s < steps; s++) {
      const prevY = p.y;
      p.x += v.x * sdt;
      p.z += v.z * sdt;
      w.confine(p, v); // the edge of the map: a crater's rim, a ring's sides

      const stepUp = this.onGround ? M.STEP_HEIGHT : M.AIR_STEP;
      if (w.collideXZ(p, R, p.y, p.y + this.height, stepUp, hit)) {
        const vn = v.x * hit.nx + v.z * hit.nz;
        if (vn < 0) {
          v.x -= vn * hit.nx;
          v.z -= vn * hit.nz;
        }
        this.wallNx = hit.nx;
        this.wallNz = hit.nz;
        this.wallBox = hit.box;
        this.wallT = 0;
        if (!this.onGround && this.tryMantle(hit.nx, hit.nz, hit.box)) return;
        if (this.dashT >= 0 && this.dashDx * hit.nx + this.dashDz * hit.nz < -0.7) {
          this.dashT = -1; // dashed straight into a wall
          this.dashJumpWindow = false;
        }
      }

      p.y += v.y * sdt;
      if (v.y > 0) {
        const c = w.ceilingAt(p.x, p.z, R, prevY + this.height);
        if (p.y + this.height > c) {
          p.y = c - this.height;
          v.y = 0;
        }
      }

      const sup = w.supportAt(p.x, p.z, R, prevY, stepUp);
      const n = w.supBox ? UP : w.normalAt(p.x, p.z, this.tn);
      const gap = p.y - sup;
      if (this.onGround) {
        if (n.y < M.WALKABLE_NY && gap <= M.STICK_DIST) {
          this.surf(n, sup, gap);
        } else if (gap <= 0.004 || (gap <= M.STICK_DIST && v.y <= M.LAUNCH_VY)) {
          p.y = sup;
          this.groundN.x = n.x;
          this.groundN.y = n.y;
          this.groundN.z = n.z;
        } else {
          // ran off an edge, or came up a ramp too fast to stay glued to it (trimp)
          this.onGround = false;
          this.airTime = 0;
          this.jumped = false;
        }
      } else if (gap <= 0) {
        if (n.y >= M.WALKABLE_NY) this.land(n, sup);
        else this.surf(n, sup, gap);
      }
    }
  }

  checkPads() {
    if (!this.onGround) return;
    const pads = this.world.pads;
    const p = this.pos;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      const dx = this.world.wrapDx(p.x - pad.x);
      const dz = p.z - pad.z;
      if (dx * dx + dz * dz < pad.r * pad.r && Math.abs(p.y - pad.y) < 1) {
        this.vel.y = M.PAD_VY;
        this.vel.x *= 1.15;
        this.vel.z *= 1.15;
        this.onGround = false;
        this.jumped = true;
        this.sliding = false;
        this.dashT = -1;
        this.airTime = M.COYOTE;
        this.emit('pad');
        return;
      }
    }
  }

  /** Short label for the HUD / debugging. */
  get state() {
    if (this.mantle) return 'MANTLE';
    if (this.tether && !this.onGround) return 'SWING';
    if (this.dashT >= 0) return this.dashAir ? 'AIR DASH' : 'DASH';
    if (this.sliding) return 'SLIDE';
    if (this.surfing) return 'SURF';
    if (this.wallSliding) return 'WALL SLIDE';
    if (!this.onGround) return 'AIR';
    if (this.planted) return 'PLANT';
    if (this.crouching) return 'CROUCH';
    return 'RUN';
  }
}
