'use strict';

// Only high-bit key state is sampled. A chord is overlapping held keys, not a sequence.
// One edge per complete release of BOTH keys prevents repeat while either key is held.
class ChordDetector {
  constructor({ debounceMs = 180 } = {}) {
    this.armed = false;
    this.lastTrigger = -Infinity;
    this.debounceMs = debounceMs;
  }
  sample(f8, g, now = Date.now()) {
    if (typeof f8 !== 'boolean' || typeof g !== 'boolean' || !Number.isFinite(now)) return false;
    if (!f8 && !g) this.armed = true;
    if (f8 && g && this.armed && now - this.lastTrigger >= this.debounceMs) {
      this.armed = false;
      this.lastTrigger = now;
      return true;
    }
    return false;
  }
}
module.exports = { ChordDetector };
