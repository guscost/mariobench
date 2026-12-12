const canvas = document.getElementById('game')! as HTMLCanvasElement
const ctx = canvas.getContext('2d')!

function loop(): void {
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  requestAnimationFrame(loop)
}

loop()
