// The squares of a QR code, as one SVG path. Drawn here so that a one-time code is never sent to anyone else's service.
const make = require("qrcode-generator");
module.exports = text => {
  const qr = make(0, "M"); qr.addData(text); qr.make();
  const size = qr.getModuleCount(); let path = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let n = 0; while (x + n < size && qr.isDark(y, x + n)) n++;
    if (n) { path += `M${x} ${y}h${n}v1h-${n}z`; x += n; }
  }
  return { size, path };
};
