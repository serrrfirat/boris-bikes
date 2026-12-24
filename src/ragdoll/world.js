import { QI, add, cross, dot, len, mad, mul, norm, qfromto, qrot, sat, sub, vlerp } from './math.js';
export const World = class i {
  static async create(t, n = {}) {
    let s = await t(n.wasm || {});
    return new i(s, n);
  }
  constructor(t, { gravity: n = -9.81, dt: s = 1 / 240 } = {}) {
    this.J = t;
    this.dt = s;
    this.g = -n;
    let A = new t.JoltSettings();
    A.mMaxWorkerThreads = 0;
    let a = new t.ObjectLayerPairFilterTable(5);
    a.EnableCollision(0, 1);
    a.EnableCollision(0, 2);
    a.EnableCollision(1, 1);
    a.EnableCollision(1, 2);
    a.EnableCollision(2, 2);
    // 3 and 4: loose things, such as a bike that has lost its rider. In 3 people pass through them, in 4 they do not; nobody takes either for the ground.
    for (const k of [3, 4]) for (const o of [0, 1, k]) a.EnableCollision(o, k);
    a.EnableCollision(2, 4);
    let p = new t.BroadPhaseLayerInterfaceTable(5, 2),
      c = new t.BroadPhaseLayer(0),
      l = new t.BroadPhaseLayer(1);
    p.MapObjectToBroadPhaseLayer(0, c);
    p.MapObjectToBroadPhaseLayer(1, l);
    for (const k of [2, 3, 4]) p.MapObjectToBroadPhaseLayer(k, l);
    A.mObjectLayerPairFilter = a;
    A.mBroadPhaseLayerInterface = p;
    A.mObjectVsBroadPhaseLayerFilter = new t.ObjectVsBroadPhaseLayerFilterTable(p, 2, a, 5);
    this.jolt = new t.JoltInterface(A);
    t.destroy(A);
    this.sys = this.jolt.GetPhysicsSystem();
    this.bi = this.sys.GetBodyInterface();
    this.sys.SetGravity(new t.Vec3(0, n, 0));
    let _ = this.sys.GetPhysicsSettings();
    _.mNumVelocitySteps = 14;
    _.mNumPositionSteps = 4;
    _.mPenetrationSlop = 0.004;
    _.mSpeculativeContactDistance = 0.012;
    _.mTimeBeforeSleep = 0.7;
    this.sys.SetPhysicsSettings(_);
    this.bodies = new Map();
    this.loose = [];
    this.hazards = new Set();
    this.grabs = [];
    this.groups = 0;
    this.time = 0;
    this.contactSink = null;
    this._setupContacts();
    this._setupRays();
    this._v = new t.Vec3();
    this._v2 = new t.Vec3();
    this._r = new t.RVec3();
    this._q = new t.Quat(0, 0, 0, 1);
  }
  // vectors made for one call; tidy() gives their memory back afterwards
  V(t) {
    return this.keep(new this.J.Vec3(t[0], t[1], t[2]));
  }
  RV(t) {
    return this.keep(new this.J.RVec3(t[0], t[1], t[2]));
  }
  Q(t) {
    return this.keep(new this.J.Quat(t[0], t[1], t[2], t[3]));
  }
  keep(o) {
    this.loose.push(o);
    return o;
  }
  tidy() {
    for (const o of this.loose) this.J.destroy(o);
    this.loose.length = 0;
  }
  tv(t) {
    return (this._v.Set(t[0], t[1], t[2]), this._v);
  }
  tv2(t) {
    return (this._v2.Set(t[0], t[1], t[2]), this._v2);
  }
  tr(t) {
    return (this._r.Set(t[0], t[1], t[2]), this._r);
  }
  tq(t) {
    return (this._q.Set(t[0], t[1], t[2], t[3]), this._q);
  }
  _setupContacts() {
    let t = this.J,
      n = new t.ContactListenerJS(),
      s = (A, a, p, c, l) => {
        let _ = t.wrapPointer(A, t.Body),
          u = t.wrapPointer(a, t.Body),
          d = this.bodies.get(_.GetID().GetIndex()),
          f = this.bodies.get(u.GetID().GetIndex());
        if (!d || !f || (!d.sink && !f.sink && !d.onHit && !f.onHit)) return;
        let j = t.wrapPointer(p, t.ContactManifold),
          y = t.wrapPointer(c, t.ContactSettings),
          b = j.get_mWorldSpaceNormal(),
          E = [b.GetX(), b.GetY(), b.GetZ()],
          C = j.GetWorldSpaceContactPointOn1(0),
          g = [C.GetX(), C.GetY(), C.GetZ()],
          v = j.get_mPenetrationDepth(),
          k = d.velAt(g),
          $ = f.velAt(g),
          x = sub(k, $),
          S = dot(x, E);
        d.sink && d.sink.onContact(d, f, g, mul(E, -1), S, x, y, l, v);
        f.sink && f.sink.onContact(f, d, g, E, S, mul(x, -1), y, l, v);
        l && (d.onHit && d.onHit(f, g, S), f.onHit && f.onHit(d, g, S));
      };
    n.OnContactValidate = () => t.ValidateResult_AcceptAllContactsForThisBodyPair;
    n.OnContactAdded = (A, a, p, c) => s(A, a, p, c, true);
    n.OnContactPersisted = (A, a, p, c) => s(A, a, p, c, false);
    n.OnContactRemoved = () => {};
    this.sys.SetContactListener(n);
    this._listener = n;
  }
  _setupRays() {
    let t = this.J;
    this._ray = {
      set: new t.RayCastSettings(),
      col: new t.CastRayClosestHitCollisionCollector(),
      bpf: new t.BroadPhaseLayerFilter(),
      sf: new t.ShapeFilter(),
      bf: new t.BodyFilterJS(),
      lay: new t.ObjectLayerFilterJS(),
    };
    this._mask = 3;
    this._ray.lay.ShouldCollide = (n) => !!((this._mask >> n) & 1);
    this._skip = null;
    this._ray.bf.ShouldCollide = () => true;
    this._ray.bf.ShouldCollideLocked = (n) => {
      if (!this._skip) return true;
      let s = t.wrapPointer(n, t.Body);
      return !this._skip.has(s.GetID().GetIndex());
    };
    this._rayObj = new t.RRayCast(new t.RVec3(0, 0, 0), new t.Vec3(0, -1, 0));
  }
  ray(t, n, s = 10, A = 3, a = null) {
    let p = this.J,
      c = this._ray;
    if (
      ((this._mask = A),
      (this._skip = a),
      c.col.Reset(),
      (this._rayObj.mOrigin = this.tr(t)),
      (this._rayObj.mDirection = this.tv(mul(n, s))),
      this.sys.GetNarrowPhaseQuery().CastRay(this._rayObj, c.set, c.col, c.bpf, c.lay, c.bf, c.sf),
      !c.col.HadHit())
    )
      return null;
    let l = c.col.mHit,
      _ = l.mFraction,
      u = mad(t, n, _ * s),
      d = l.mBodyID.GetIndex(),
      f = this.bodies.get(d),
      j = f ? f.normalAt(l.mSubShapeID2, u) : [0, 1, 0];
    return {
      t: _ * s,
      p: u,
      n: j,
      body: f,
    };
  }
  shape(t) {
    let n = this.J,
      s;
    switch (t.type) {
      case 'box':
        s = new n.BoxShapeSettings(this.V(t.half), Math.min(t.r ?? 0.02, Math.min(...t.half) * 0.5));
        break;
      case 'sphere':
        s = new n.SphereShapeSettings(t.r);
        break;
      case 'cylinder':
        s = new n.CylinderShapeSettings(t.h, t.r, Math.min(0.02, t.r * 0.3));
        break;
      case 'hull': {
        s = new n.ConvexHullShapeSettings();
        for (let A of t.pts) s.mPoints.push_back(this.V(A));
        s.mMaxConvexRadius = t.r ?? 0.015;
        break;
      }
      case 'capsule': {
        let A = sub(t.b, t.a),
          a = len(A),
          p = mul(A, -1 / (a || 1)),
          c = Math.abs(t.r0 - t.r1) < 0.003 ? new n.CapsuleShapeSettings(a / 2, (t.r0 + t.r1) / 2) : new n.TaperedCapsuleShapeSettings(a / 2, t.r0, t.r1);
        s = new n.RotatedTranslatedShapeSettings(this.V(vlerp(t.a, t.b, 0.5)), this.Q(qfromto([0, 1, 0], p)), c);
        break;
      }
      case 'compound': {
        s = new n.StaticCompoundShapeSettings();
        for (let A of t.parts) s.AddShape(this.V(A.pos || [0, 0, 0]), this.Q(A.q || QI), this.shapeSettings(A), 0);
        break;
      }
      default:
        throw new Error('shape ' + t.type);
    }
    return s;
  }
  shapeSettings(t) {
    return this.shape(t);
  }
  add(t) {
    let n = this.J,
      set = this.shape(t.shape),
      A = set.Create();
    if (A.HasError()) throw new Error('shape error ' + A.GetError().c_str());
    let a = A.Get();
    a.AddRef();
    n.destroy(set);
    let
      p = t.motion === 'static' ? n.EMotionType_Static : t.motion === 'kinematic' ? n.EMotionType_Kinematic : n.EMotionType_Dynamic,
      c = new n.BodyCreationSettings(a, this.RV(t.pos || [0, 0, 0]), this.Q(t.q || QI), p, t.layer ?? (t.motion === 'static' ? 0 : 1));
    c.mFriction = t.friction ?? 0.7;
    c.mRestitution = t.restitution ?? 0;
    c.mAllowDynamicOrKinematic = true;
    c.mLinearDamping = t.linDamp ?? 0.02;
    c.mAngularDamping = t.angDamp ?? 0.05;
    c.mMaxAngularVelocity = t.maxW ?? 40;
    c.mMaxLinearVelocity = 90;
    c.mAllowSleeping = t.sleep ?? true;
    t.sensor && (c.mIsSensor = true);
    t.ccd && (c.mMotionQuality = n.EMotionQuality_LinearCast);
    t.kinVsStatic && (c.mCollideKinematicVsNonDynamic = true);
    t.mass &&
      ((c.mOverrideMassProperties = n.EOverrideMassProperties_CalculateInertia), (c.mMassPropertiesOverride.mMass = t.mass), t.inertia && (c.mInertiaMultiplier = t.inertia));
    t.group && (c.mCollisionGroup = new n.CollisionGroup(t.group.filter, t.group.id, t.group.sub));
    let l = this.bi.CreateBody(c);
    this.bi.AddBody(l.GetID(), p === n.EMotionType_Static ? n.EActivation_DontActivate : n.EActivation_Activate);
    n.destroy(c);
    a.Release();
    this.tidy();
    let _ = new Body(this, l, t);
    return (this.bodies.set(_.idx, _), _);
  }
  remove(t) {
    this.hazards.delete(t);
    this.grabs = this.grabs.filter((n) => n.body !== t);
    this.bi.RemoveBody(t.id);
    this.bi.DestroyBody(t.id);
    this.bodies.delete(t.idx);
  }
  selfFilter(t, n) {
    let s = new this.J.GroupFilterTable(t);
    for (let [A, a] of n) s.DisableCollision(A, a);
    return {
      filter: s,
      id: ++this.groups,
    };
  }
  joint(t, n, s, A) {
    let a = this.J,
      p = new a.SwingTwistConstraintSettings();
    p.mSpace = a.EConstraintSpace_WorldSpace;
    p.mPosition1 = this.RV(s);
    p.mPosition2 = this.RV(s);
    p.mTwistAxis1 = this.V(A.x1);
    p.mPlaneAxis1 = this.V(A.y1);
    p.mTwistAxis2 = this.V(A.x2);
    p.mPlaneAxis2 = this.V(A.y2);
    p.mSwingType = A.type === 'pyramid' ? a.ESwingType_Pyramid : a.ESwingType_Cone;
    p.mPlaneHalfConeAngle = A.plane;
    p.mNormalHalfConeAngle = A.normal;
    p.mTwistMinAngle = A.tw0;
    p.mTwistMaxAngle = A.tw1;
    let c = a.castObject(p.Create(t.b, n.b), a.SwingTwistConstraint);
    return (this.sys.AddConstraint(c), a.destroy(p), this.tidy(), new Joint(this, c));
  }
  hazard(t, n = true) {
    return (n ? this.hazards.add(t) : this.hazards.delete(t), t);
  }
  grab(t, n, s, A = 0.025) {
    this.grabs.push({
      body: t,
      a: n,
      b: s,
      r: A,
    });
  }
  nearestGrab(t, n) {
    let s = null;
    for (let A of this.grabs) {
      let a = A.body,
        p = add(a.p, qrot(a.q, A.a)),
        c = add(a.p, qrot(a.q, A.b)),
        l = sub(c, p),
        _ = sat(dot(sub(t, p), l) / dot(l, l)),
        u = mad(p, l, _),
        d = len(sub(u, t));
      d < n &&
        (!s || d < s.d) &&
        (s = {
          p: u,
          d,
          g: A,
          axis: norm(l),
        });
    }
    return s;
  }
  point(t, n, s, A, { freq: a = 0, damp: p = 1, stiff: c = 0 } = {}) {
    let l = this.J,
      _ = new l.DistanceConstraintSettings();
    if (
      ((_.mSpace = l.EConstraintSpace_WorldSpace),
      (_.mPoint1 = this.RV(s)),
      (_.mPoint2 = this.RV(A)),
      (_.mMinDistance = 0),
      (_.mMaxDistance = 0),
      a && ((_.mLimitsSpringSettings.mFrequency = a), (_.mLimitsSpringSettings.mDamping = p)),
      c)
    ) {
      let d = _.mLimitsSpringSettings;
      d.mMode = l.ESpringMode_StiffnessAndDamping;
      d.mStiffness = c;
      d.mDamping = p;
    }
    let u = _.Create(t.b, n.b);
    return (
      this.sys.AddConstraint(u),
      l.destroy(_),
      this.tidy(),
      {
        remove: () => this.sys.RemoveConstraint(u),
      }
    );
  }
  step() {
    this.jolt.Step(this.dt, 1);
    this.time += this.dt;
  }
};
const Body = class {
  constructor(t, n, s) {
    this.w = t;
    this.b = n;
    this.id = n.GetID();
    this.idx = this.id.GetIndex();
    this.def = s;
    this.sink = null;
    this.onHit = null;
    this.tag = s.tag || null;
    this.mass = s.mass || 0;
    this.p = (s.pos || [0, 0, 0]).slice();
    this.q = (s.q || QI).slice();
    this.v = [0, 0, 0];
    this.w_ = [0, 0, 0];
    this.c = this.p.slice();
    this.fixed = s.motion === 'static';
  }
  read() {
    let t = this.b,
      n = t.GetPosition();
    return (
      (this.p = [n.GetX(), n.GetY(), n.GetZ()]),
      (n = t.GetRotation()),
      (this.q = [n.GetX(), n.GetY(), n.GetZ(), n.GetW()]),
      (n = t.GetCenterOfMassPosition()),
      (this.c = [n.GetX(), n.GetY(), n.GetZ()]),
      this.fixed || ((n = t.GetLinearVelocity()), (this.v = [n.GetX(), n.GetY(), n.GetZ()]), (n = t.GetAngularVelocity()), (this.w_ = [n.GetX(), n.GetY(), n.GetZ()])),
      this
    );
  }
  velAt(t) {
    if (this.fixed) return [0, 0, 0];
    let n = this.b,
      s = n.GetLinearVelocity(),
      A = [s.GetX(), s.GetY(), s.GetZ()];
    s = n.GetAngularVelocity();
    let a = [s.GetX(), s.GetY(), s.GetZ()];
    return ((s = n.GetCenterOfMassPosition()), add(A, cross(a, [t[0] - s.GetX(), t[1] - s.GetY(), t[2] - s.GetZ()])));
  }
  normalAt(t, n) {
    let s = this.b.GetWorldSpaceSurfaceNormal(t, this.w.tr(n));
    return [s.GetX(), s.GetY(), s.GetZ()];
  }
  force(t, n) {
    n ? this.b.AddForce(this.w.tv(t), this.w.tr(n)) : this.b.AddForce(this.w.tv(t));
  }
  torque(t) {
    this.b.AddTorque(this.w.tv(t));
  }
  impulse(t, n) {
    this.w.bi.ActivateBody(this.id);
    n ? this.b.AddImpulse(this.w.tv(t), this.w.tr(n)) : this.b.AddImpulse(this.w.tv(t));
  }
  setVel(t, n) {
    this.b.SetLinearVelocity(this.w.tv(t));
    n && this.b.SetAngularVelocity(this.w.tv(n));
  }
  setOriginVel(t, n) {
    let s = sub(this.c, this.p);
    this.setVel(add(t, cross(n, s)), n);
  }
  place(t, n) {
    this.w.bi.SetPositionAndRotation(this.id, this.w.tr(t), this.w.tq(n), this.w.J.EActivation_Activate);
  }
  moveTo(t, n) {
    this.w.bi.MoveKinematic(this.id, this.w.tr(t), this.w.tq(n), this.w.dt);
  }
  motion(t) {
    let n = this.w.J;
    this.w.bi.SetMotionType(this.id, t === 'kinematic' ? n.EMotionType_Kinematic : n.EMotionType_Dynamic, n.EActivation_Activate);
  }
  friction(t) {
    this.b.SetFriction(t);
  }
  wake() {
    this.w.bi.ActivateBody(this.id);
  }
  active() {
    return this.b.IsActive();
  }
  layer(t) {
    this.w.bi.SetObjectLayer(this.id, t);
  }
  sleepable(t) {
    this.b.SetAllowSleeping(t);
  }
};
const Joint = class {
  remove() {
    this.w.sys.RemoveConstraint(this.c);
  }
  constructor(t, n) {
    this.w = t;
    this.c = n;
    let s = t.J;
    this.sw = n.GetSwingMotorSettings();
    this.tw = n.GetTwistMotorSettings();
    for (let A of [this.sw, this.tw]) A.mSpringSettings.mMode = s.ESpringMode_StiffnessAndDamping;
    n.SetSwingMotorState(s.EMotorState_Position);
    n.SetTwistMotorState(s.EMotorState_Position);
  }
  drive(t, n, s, A, a = 0.6) {
    let p = this.sw,
      c = this.tw;
    p.mSpringSettings.mStiffness = n;
    p.mSpringSettings.mDamping = s;
    p.mMinTorqueLimit = -A;
    p.mMaxTorqueLimit = A;
    c.mSpringSettings.mStiffness = n * a;
    c.mSpringSettings.mDamping = s * a;
    c.mMinTorqueLimit = -A * a;
    c.mMaxTorqueLimit = A * a;
    this.c.SetTargetOrientationBS(this.w.tq(t));
  }
};
