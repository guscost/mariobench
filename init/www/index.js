(() => {
  // src/index.ts
  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");
  function loop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    requestAnimationFrame(loop);
  }
  loop();
})();
