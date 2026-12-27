const srv = require('../server.js');
// A Vercel-útvonalat a Socket.IO alapútvonalára írjuk át.
srv.prependListener('upgrade', req => {
  const q = req.url.indexOf('?');
  req.url = '/socket.io/' + (q < 0 ? '' : req.url.slice(q));
});
module.exports = srv;
