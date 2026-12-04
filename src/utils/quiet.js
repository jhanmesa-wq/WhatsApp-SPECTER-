// Silencia temporalmente las despedidas de un grupo (por ejemplo durante .kickall)
const quiet = new Map();

function setQuiet(jid, ms) {
  quiet.set(jid, Date.now() + ms);
}

function clearQuiet(jid) {
  quiet.delete(jid);
}

function isQuiet(jid) {
  const until = quiet.get(jid);
  if (!until) return false;
  if (Date.now() > until) {
    quiet.delete(jid);
    return false;
  }
  return true;
}

module.exports = { setQuiet, clearQuiet, isQuiet };
