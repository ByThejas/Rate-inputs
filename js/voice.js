/*
 * Speech to text. Claude pages use the platform's dictation. A normal website
 * uses the browser's speech recognition. Resolves null when neither exists.
 *   voice.start(onText, onEnd(finalText, error))  /  voice.stop()
 */
(function (root) {
'use strict';

function claudeVoice(d) {
  let spoken = '', text = () => {}, end = null, quiet;
  const stop = () => d.stop().catch(() => {});
  const wait = ms => { clearTimeout(quiet); quiet = setTimeout(stop, ms); };
  const finish = error => { clearTimeout(quiet); const done = end; end = null; if (done) done(spoken.trim(), error); };
  d.onPartial(e => { if (e.text) { text((spoken + ' ' + e.text).trim()); wait(2000); } });
  d.onFinal(e => { spoken += e.text; text(spoken.trim()); wait(1500); });
  d.onState(e => { if (e.state === 'idle') finish(e.reason === 'not_granted' ? 'blocked' : e.reason === 'unavailable' ? 'unavailable' : null); });
  return {
    start(onText, onEnd) {
      spoken = ''; text = onText; end = onEnd;
      d.start({ language: 'en' }).then(() => wait(8000))
        .catch(e => finish(e.code === 'not_granted' ? 'blocked' : e.code === 'unavailable' ? 'unavailable' : 'failed'));
    },
    stop,
  };
}

function browserVoice(Recognition) {
  let rec;
  return {
    start(onText, onEnd) {
      let spoken = '', error = null;
      rec = new Recognition();
      rec.lang = 'en-IN';
      rec.interimResults = true;
      rec.onresult = e => { spoken = Array.from(e.results, r => r[0].transcript).join(' '); onText(spoken); };
      rec.onerror = e => { error = /not-allowed|service-not/.test(e.error) ? 'blocked' : /no-speech|aborted/.test(e.error) ? null : 'failed'; };
      rec.onend = () => onEnd(spoken.trim(), error);
      try { rec.start(); } catch (e) { onEnd('', 'failed'); }
    },
    stop() { if (rec) rec.stop(); },
  };
}

async function openVoice() {
  if (root.claude) {
    const d = await root.claude.use('dictation');
    return d ? claudeVoice(d) : null;
  }
  const Recognition = root.SpeechRecognition || root.webkitSpeechRecognition;
  return Recognition ? browserVoice(Recognition) : null;
}

root.PriceLog = Object.assign(root.PriceLog || {}, { openVoice });
})(window);
