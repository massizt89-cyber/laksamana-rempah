// Input: keyboard + mouse. Tombol panah mengemudi, spasi menembak broadside
// ke sisi busur yang berisi musuh, T dagang, R perencana rute, P jeda.
export function createInput() {
  return {
    left: false, right: false, up: false, down: false,
    fire: null, // 'left' | 'right' | null, disetel sekali per tembakan
    pressedKey: null, clicked: null,
  };
}

export function attachInput(input, canvas, handlers) {
  const keyMap = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    a: 'left', d: 'right', w: 'up', s: 'down',
  };
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const mapped = keyMap[event.key];
    if (mapped) {
      input[mapped] = true;
      event.preventDefault();
      return;
    }
    if (event.key === ' ') {
      input.fire = handlers.pickFireSide ? handlers.pickFireSide() : 'right';
      event.preventDefault();
      return;
    }
    input.pressedKey = event.key.toLowerCase();
  });
  window.addEventListener('keyup', (event) => {
    const mapped = keyMap[event.key];
    if (mapped) input[mapped] = false;
  });
  canvas.addEventListener('click', (event) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    input.clicked = {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  });
  window.addEventListener('blur', () => {
    input.left = false; input.right = false; input.up = false; input.down = false;
  });
}