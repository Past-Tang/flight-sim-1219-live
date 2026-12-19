// Keyboard and mouse input controller for flight stick, throttle, systems, and weapons.

export function createInputController(canvas, callbacks) {
  const keys = new Set();
  let mouseDragging = false;
  let mousePitch = 0;
  let mouseRoll = 0;
  let mouseFire = false;

  const onKeyDown = (ev) => {
    const code = ev.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
      ev.preventDefault();
    }
    if (!keys.has(code)) {
      if (code === 'Enter') callbacks.onStart?.();
      if (code === 'KeyP') callbacks.onPause?.();
      if (code === 'KeyC') callbacks.onCamera?.();
      if (code === 'KeyG') callbacks.onGear?.();
      if (code === 'KeyF') callbacks.onFlaps?.();
      if (code === 'KeyB') callbacks.onAirbrake?.();
      if (code === 'Tab') callbacks.onAfterburner?.();
      if (code === 'KeyM') callbacks.onMissile?.();
      if (code === 'KeyX') callbacks.onFlare?.();
    }
    keys.add(code);
    callbacks.onGesture?.();
  };

  const onKeyUp = (ev) => {
    keys.delete(ev.code);
  };

  const onMouseDown = (ev) => {
    callbacks.onGesture?.();
    if (ev.button === 0) {
      mouseDragging = true;
      mouseFire = true;
    } else if (ev.button === 2) {
      callbacks.onMissile?.();
    }
  };

  const onMouseUp = (ev) => {
    if (ev.button === 0) {
      mouseDragging = false;
      mouseFire = false;
      mousePitch = 0;
      mouseRoll = 0;
    }
  };

  const onMouseMove = (ev) => {
    if (!mouseDragging) return;
    const nx = (ev.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = (ev.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    mouseRoll = Math.max(-1, Math.min(1, nx * 1.4));
    mousePitch = Math.max(-1, Math.min(1, ny * 1.4));
  };

  const onContextMenu = (ev) => ev.preventDefault();

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('contextmenu', onContextMenu);

  function sample() {
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    let throttleDelta = 0;

    if (keys.has('KeyW') || keys.has('ArrowUp')) pitch -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) pitch += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) roll -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) roll += 1;
    if (keys.has('KeyQ')) yaw += 1;
    if (keys.has('KeyE')) yaw -= 1;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) throttleDelta += 1;
    if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) throttleDelta -= 1;

    if (mouseDragging && pitch === 0 && roll === 0) {
      pitch = mousePitch;
      roll = mouseRoll;
    }

    return {
      pitch,
      roll,
      yaw,
      throttleDelta,
      fireCannon: keys.has('Space') || mouseFire,
    };
  }

  function destroy() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    window.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('contextmenu', onContextMenu);
  }

  return { sample, destroy };
}
