export class Spring1D {
  public value: number;
  public target: number;
  public velocity: number;
  public stiffness: number;
  public damping: number;

  constructor(initialValue = 0, stiffness = 280, damping = 24) {
    this.value = initialValue;
    this.target = initialValue;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  public step(dt: number): number {
    const clampedDt = Math.min(Math.max(dt, 0.0005), 0.033);
    const displacement = this.value - this.target;
    const force = -this.stiffness * displacement - this.damping * this.velocity;
    this.velocity += force * clampedDt;
    this.value += this.velocity * clampedDt;
    return this.value;
  }

  public snap(value: number): void {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }
}

export class Spring2D {
  public x: Spring1D;
  public y: Spring1D;

  constructor(initialX = 0, initialY = 0, stiffness = 260, damping = 24) {
    this.x = new Spring1D(initialX, stiffness, damping);
    this.y = new Spring1D(initialY, stiffness, damping);
  }

  public setTarget(tx: number, ty: number): void {
    this.x.target = tx;
    this.y.target = ty;
  }

  public snap(x: number, y: number): void {
    this.x.snap(x);
    this.y.snap(y);
  }

  public step(dt: number): { x: number; y: number; vx: number; vy: number } {
    const x = this.x.step(dt);
    const y = this.y.step(dt);
    return {
      x,
      y,
      vx: this.x.velocity,
      vy: this.y.velocity,
    };
  }
}
