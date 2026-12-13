(function () {
  if (navigator.requestMIDIAccess) return;
  var outputs = new Map();
  var inputs = new Map();
  var access = { outputs: outputs, inputs: inputs, sysexEnabled: true, onstatechange: null };
  var post = function (msg) { try { window.webkit.messageHandlers.midi.postMessage(msg); } catch (e) {} };

  function makeOutput(p) {
    return { id: p.id, name: p.name, type: 'output', state: 'connected',
      send: function (data) { post({ op: 'send', id: p.id, data: Array.prototype.slice.call(data) }); } };
  }
  function makeInput(p) {
    return { id: p.id, name: p.name, type: 'input', state: 'connected', onmidimessage: null };
  }

  window.__midiPorts = function (list) {
    var old = new Map(inputs);
    outputs.clear();
    (list.outputs || []).forEach(function (p) { outputs.set(p.id, makeOutput(p)); });
    inputs.clear();
    (list.inputs || []).forEach(function (p) { inputs.set(p.id, old.get(p.id) || makeInput(p)); });
    if (typeof access.onstatechange === 'function') { try { access.onstatechange({}); } catch (e) {} }
  };

  window.__midiIn = function (id, messages) {
    var input = inputs.get(id);
    if (!input || typeof input.onmidimessage !== 'function') return;
    messages.forEach(function (m) { try { input.onmidimessage({ data: new Uint8Array(m) }); } catch (e) {} });
  };

  var ready = null;
  navigator.requestMIDIAccess = function () {
    if (!ready) {
      ready = new Promise(function (resolve) {
        window.__midiReady = function () { resolve(access); };
        post({ op: 'init' });
      });
    }
    return ready;
  };
})();
