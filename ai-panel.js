/* SK-Music-Studio — Real AI panel (BYO API key).
   The key is stored ONLY in this browser's localStorage and sent ONLY to the
   provider/base-URL the user selects. The panel never sends it anywhere else.
   Agent loop: the model sees studio state, issues one CMD at a time, receives
   the built-in operator's result, and continues until it replies DONE. */
(function () {
  "use strict";
  const LS = { key: "skAiKey", base: "skAiBase", model: "skAiModel", prov: "skAiProvider" };
  const PROVIDERS = {
    openai:     { label: "OpenAI",          base: "https://api.openai.com/v1",                 model: "gpt-4o-mini" },
    openrouter: { label: "OpenRouter",      base: "https://openrouter.ai/api/v1",              model: "openai/gpt-4o-mini" },
    groq:       { label: "Groq (fast/free tier)", base: "https://api.groq.com/openai/v1",      model: "openai/gpt-oss-120b" },
    gemini:     { label: "Google Gemini",   base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.0-flash" },
    custom:     { label: "Custom (any OpenAI-compatible)", base: "", model: "" }
  };
  const SYSTEM = [
    "You are an autonomous assistant operating inside SK-Music-Studio, a browser DAW, like a human engineer driving the studio.",
    "You can ANSWER questions and PERFORM actions step by step. Explain in short, simple English while you work.",
    "Protocol for every reply:",
    "- Optional short narration: what you are about to do, or the answer so far.",
    "- Then EITHER exactly one line: CMD: <one plain instruction for the built-in studio operator>",
    "  OR finish with: DONE: <short final summary for the user> (and no CMD).",
    "After each CMD, the system runs it in the real studio and sends you the actual result. Then continue with the next CMD, or DONE when the whole task is complete.",
    "NEVER claim an action succeeded until the result confirms it. If a result is an error, adapt: explain and try a correct command.",
    "The built-in operator understands e.g.: list tracks; set tempo to 140; set key to A minor;",
    "open the trap template; open the afrobeats template; open the drill template; open the amapiano template;",
    "open the song template; open the beat template; new project; load beat drum loop;",
    "add reverb to Vocals; add EQ to Beat; add compressor/delay/autotune/limiter to <track>;",
    "apply SK Vocal Chain to Vocals (also SK Radio Vocal, SK Podcast Voice, SK Lo-Fi Chain, SK Mastering Chain, SK Autotune, SK Afrobeats Vocal, SK Trap Chain, SK Drill Chain, SK Amapiano Chain);",
    "set <track> volume to -6 dB; pan <track> left; mute/unmute/solo <track>; rename <track> to <name>;",
    "play; stop; move the playhead right; go to bar 5; back to the start; add audio track; add instrument track; add Nano;",
    "split this song into stems; save the project; export the song; save a bundle; show the mixer; show the piano roll; show the timeline;",
    "master my song; set up a recording session; set up a beat session.",
    "Use exact track names from the state/results given to you. ONE CMD per reply only."
  ].join("\n");

  const $ = (s, r) => (r || document).querySelector(s);
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function css() {
    const st = el("style");
    st.textContent = `
#skAiBtn{position:fixed;right:16px;bottom:44px;z-index:9998;background:#0e7490;color:#fff;border:0;border-radius:999px;
 padding:12px 18px;font:600 15px system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.45)}
#skAiBtn:hover{background:#0891b2}
#skAiPanel{position:fixed;top:0;right:0;height:100%;width:min(392px,94vw);z-index:9999;background:#14181b;color:#e5edf2;
 border-left:1px solid #2b343b;font:14px/1.45 system-ui,sans-serif;box-shadow:-12px 0 32px rgba(0,0,0,.5);
 transform:translateX(105%);transition:transform .22s ease;display:flex;flex-direction:column}
#skAiPanel.open{transform:none}
#skAiPanel .hd{padding:16px;border-bottom:1px solid #2b343b;display:flex;justify-content:space-between;align-items:center}
#skAiPanel h2{margin:0;font-size:18px}
#skAiPanel .bd{padding:16px;overflow-y:auto;flex:1}
#skAiPanel label{display:block;margin:12px 0 4px;font-weight:600;color:#bfe9f5}
#skAiPanel input,#skAiPanel select,#skAiPanel textarea{width:100%;box-sizing:border-box;background:#0d1114;color:#fff;
 border:1px solid #39434d;border-radius:10px;padding:10px;font-size:14px}
#skAiPanel .note{color:#93a5b1;font-size:12px;margin-top:4px}
#skAiPanel .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
#skAiPanel button.act{background:#0e7490;color:#fff;border:0;border-radius:10px;padding:10px 14px;font-weight:600;cursor:pointer}
#skAiPanel button.act:hover{background:#0891b2}
#skAiPanel button.ghost{background:transparent;color:#bfe9f5;border:1px solid #39434d;border-radius:10px;padding:10px 12px;cursor:pointer}
#skAiPanel button.big{flex:1 1 46%;padding:14px 10px;font-size:15px;background:#1b242b;border:1px solid #39434d;border-radius:12px;color:#e5edf2;cursor:pointer}
#skAiPanel button.big:hover{border-color:#22d3ee}
#skAiStatus{margin-top:10px;min-height:20px;font-size:13px}
#skAiReply{white-space:pre-wrap;background:#0d1114;border:1px solid #2b343b;border-radius:12px;padding:12px;margin-top:12px}
#skAiFinal{background:#052e22;border:1px solid #059669;border-radius:12px;padding:12px;margin-top:10px;white-space:pre-wrap}`;
    document.head.appendChild(st);
  }

  const panel = () => $("#skAiPanel");
  function build() {
    if (panel()) return;
    css();
    const btn = el("button", null, "✨ Real AI");
    btn.id = "skAiBtn"; btn.title = "Open Real AI panel (bring your own API key)";
    btn.onclick = () => panel().classList.toggle("open");
    document.body.appendChild(btn);

    const p = el("div"); p.id = "skAiPanel"; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Real AI panel");
    const hd = el("div", "hd"); hd.appendChild(el("h2", null, "✨ Real AI"));
    const x = el("button", "ghost", "✕"); x.onclick = () => p.classList.remove("open"); hd.appendChild(x); p.appendChild(hd);

    const bd = el("div", "bd");
    bd.appendChild(el("div", null, "Use a real AI model with your own API key. The key stays in this browser only — it is sent only to the provider you choose below. The AI works step-by-step in your studio: it checks the project, acts, reads each result, and keeps going until the task is done."));

    const prov = el("select"); prov.id = "skAiProv";
    for (const [v, d] of Object.entries(PROVIDERS)) { const o = el("option", null, d.label); o.value = v; prov.appendChild(o); }
    bd.appendChild(el("label", null, "AI provider")); bd.appendChild(prov);

    const base = el("input"); base.id = "skAiBase"; base.placeholder = "https://api.openai.com/v1";
    bd.appendChild(el("label", null, "Base URL")); bd.appendChild(base);

    const key = el("input"); key.id = "skAiKey"; key.type = "password"; key.placeholder = "Paste your API key here"; key.autocomplete = "off";
    bd.appendChild(el("label", null, "API key")); bd.appendChild(key);
    const showRow = el("div", "note");
    const show = el("input"); show.type = "checkbox"; show.id = "skAiShow";
    showRow.append(show, document.createTextNode(" Show key"));
    show.onchange = () => { key.type = show.checked ? "text" : "password"; };
    bd.appendChild(showRow);
    // Auto-detect provider from the key prefix typed/pasted in THIS page.
    key.addEventListener("input", () => {
      const v = key.value.trim(); if (v.length < 8) return;
      const detected = v.startsWith("gsk_") ? "groq" : v.startsWith("sk-or-") ? "openrouter" : v.startsWith("AIza") ? "gemini" : v.startsWith("sk-") ? "openai" : null;
      if (detected && prov.value !== detected) {
        prov.value = detected;
        base.value = PROVIDERS[detected].base; model.value = PROVIDERS[detected].model;
        setStatus("Detected: " + PROVIDERS[detected].label + " key ✓ — settings filled. Hit Save.", true);
      }
    });

    const model = el("input"); model.id = "skAiModel"; model.placeholder = "gpt-4o-mini";
    bd.appendChild(el("label", null, "Model")); bd.appendChild(model);
    const modelSel = el("select"); modelSel.id = "skAiModelSel";
    const pickOpt = el("option", null, "— fetch live models for this key —"); pickOpt.value = ""; modelSel.appendChild(pickOpt);
    bd.appendChild(modelSel);
    bd.appendChild(el("div", "note", "Models change often (free tiers rotate). Picking one above auto-fills the Model box. Wrong model = 404 — fetch fresh models whenever that happens."));

    const status = el("div"); status.id = "skAiStatus"; bd.appendChild(status);
    const setStatus = (t, ok) => { status.textContent = t; status.style.color = ok ? "#34d399" : (t ? "#fbbf24" : ""); };

    const row = el("div", "row");
    const save = el("button", "act", "Save"); const test = el("button", "ghost", "Test connection"); const wipe = el("button", "ghost", "Remove key");
    row.append(save, test, wipe); bd.appendChild(row);
    bd.appendChild(el("div", "note", "Tip: free keys work — Groq and OpenRouter both have free tiers. Never paste your key into chat messages to anyone."));

    const PREFERRED = ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen-qwq-32b", "llama-4-scout-17b-16e-instruct", "gemma2-9b-it"];
    async function loadModels(autoPick) {
      const c = cfg(); if (!c.key || !c.base) return;
      try {
        const r = await fetch(c.base + "/models", { headers: { Authorization: "Bearer " + c.key } });
        if (!r.ok) return;
        const j = await r.json();
        const ids = (j.data || []).map(m => m.id).filter(Boolean).sort();
        if (!ids.length) return;
        modelSel.innerHTML = "";
        ids.forEach(id => { const o = el("option", null, id); o.value = id; modelSel.appendChild(o); });
        if (!ids.includes(model.value.trim())) {
          const pick = PREFERRED.find(p2 => ids.includes(p2)) || ids.find(id => /llama.*8b|gpt-oss-20b|gemma.*9b/.test(id)) || ids[0];
          model.value = pick; modelSel.value = pick;
          setStatus("Model updated to a live one: " + pick, true);
          localStorage.setItem(LS.model, pick);
        } else { modelSel.value = model.value.trim(); }
        if (autoPick) setStatus("Live models loaded (" + ids.length + "). Current model works ✓", true);
      } catch (e) { /* offline/CORS: keep manual model */ }
    }
    modelSel.onchange = () => { if (modelSel.value) { model.value = modelSel.value; localStorage.setItem(LS.model, modelSel.value); } };

    prov.onchange = () => { const d = PROVIDERS[prov.value]; if (d.base) base.value = d.base; if (d.model) model.value = d.model; loadModels(false); };
    const cfg = () => ({ prov: prov.value, base: base.value.trim().replace(/\/+$/, ""), model: model.value.trim(), key: key.value.trim() });
    save.onclick = () => {
      const c = cfg(); localStorage.setItem(LS.prov, c.prov); localStorage.setItem(LS.base, c.base);
      localStorage.setItem(LS.model, c.model); if (c.key) localStorage.setItem(LS.key, c.key);
      setStatus("Saved in this browser only.", true);
    };
    wipe.onclick = () => { key.value = ""; localStorage.removeItem(LS.key); setStatus("Key removed from this browser."); };
    test.onclick = async () => {
      const c = cfg(); if (!c.key) return setStatus("Paste your API key first.");
      if (!c.base) return setStatus("Base URL missing — pick a provider or type one.");
      setStatus("Testing…");
      try {
        const r = await fetch(c.base + "/models", { headers: { Authorization: "Bearer " + c.key } });
        setStatus(r.ok ? "Connected ✓ — key works." : "Connection test failed: HTTP " + r.status + ". Check key/provider.", r.ok);
        if (r.ok) loadModels(true);
      } catch (e) { setStatus("Network/CORS error: " + e.message + ". Some providers block browser calls — try OpenRouter or Groq."); }
    };

    bd.appendChild(el("label", null, "One-tap studio actions (no API needed)"));
    const acts = el("div", "row");
    [["🎛️ Trap beat", "open the trap template"], ["🌍 Afrobeats", "open the afrobeats template"],
     ["🥁 Load drum loop", "load beat drum loop"], ["▶️ Play", "play"], ["⏹️ Stop", "stop"],
     ["🎚️ Split stems", "split this song into stems"], ["💾 Save project", "save the project"],
     ["🎤 Vocal session", "set up a recording session"]].forEach(([label, cmd]) => {
      const b = el("button", "big", label); b.onclick = () => runInStudio(cmd); acts.appendChild(b);
    });
    bd.appendChild(acts);

    bd.appendChild(el("label", null, "Ask the real AI — it works in the studio step by step"));
    const ask = el("textarea"); ask.id = "skAiAsk"; ask.rows = 3; ask.placeholder = "e.g. Open a trap template, set tempo to 140, add reverb to Vocals and play it";
    bd.appendChild(ask);
    const arow = el("div", "row");
    const send = el("button", "act", "Ask AI");
    const stopBtn = el("button", "ghost", "⏹ Stop AI");
    stopBtn.style.display = "none";
    arow.append(send, stopBtn); bd.appendChild(arow);
    const reply = el("div", ""); reply.id = "skAiReplyWrap"; bd.appendChild(reply);

    let cancelled = false;
    stopBtn.onclick = () => { cancelled = true; };

    async function callModel(c, messages) {
      const r = await fetch(c.base + "/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + c.key },
        body: JSON.stringify({ model: c.model || "gpt-4o-mini", messages })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error("HTTP " + r.status + " " + ((j.error && j.error.message) || ""));
      return (j.choices && j.choices[0] && j.choices[0].message.content) || "";
    }

    send.onclick = async () => {
      const c = cfg(); const q = ask.value.trim();
      if (!c.key) return setStatus("Paste + Save your API key first.");
      if (!q) return setStatus("Type a task or question first.");
      cancelled = false;
      send.disabled = true; stopBtn.style.display = "";
      reply.innerHTML = "";
      const log = el("div"); log.id = "skAiReply"; reply.appendChild(log);
      const say = t => { log.textContent += t + "\n"; log.scrollTop = log.scrollHeight; };
      const finish = t => { const f = el("div"); f.id = "skAiFinal"; f.textContent = t; reply.appendChild(f); };
      setStatus("AI working in your studio…");
      try {
        say("🔍 Checking the studio…");
        const pre = await runAndCapture("list tracks");
        say("↩ " + pre.slice(0, 220));
        const messages = [
          { role: "system", content: SYSTEM },
          { role: "user", content: "Task: " + q + "\n\nStudio state check (result of 'list tracks'): " + pre }
        ];
        let finalText = "";
        for (let step = 1; step <= 6; step++) {
          if (cancelled) { finalText = "Stopped by you."; break; }
          say("💭 Step " + step + "…");
          const text = await callModel(c, messages);
          const narration = text.replace(/^CMD:.*$/m, "").replace(/^DONE:\s*/m, "").trim();
          if (narration) say("💬 " + narration);
          const doneMatch = text.match(/^DONE:\s*(.+)$/m);
          const cmdMatch = text.match(/^CMD:\s*(.+)$/m);
          if (!cmdMatch || doneMatch) { finalText = doneMatch ? doneMatch[1].trim() : (narration || text.trim()); break; }
          const cmd = cmdMatch[1].trim();
          say("▶ " + cmd);
          const result = await runAndCapture(cmd);
          say("↩ " + result.slice(0, 260));
          messages.push({ role: "assistant", content: text });
          messages.push({ role: "user", content: "Result of executing \"" + cmd + "\" in the studio: " + result + "\nContinue the original task. Next: either one CMD line, or DONE: <short summary> when fully complete." });
          if (step === 6) finalText = "Reached max steps (6). Last result: " + result.slice(0, 200);
        }
        finish(finalText ? "✅ " + finalText : "✅ Done.");
        setStatus(cancelled ? "Stopped." : "Done ✓", true);
      } catch (e) { setStatus("AI failed: " + e.message, false); }
      send.disabled = false; stopBtn.style.display = "none";
    };

    p.appendChild(bd); document.body.appendChild(p);

    // restore saved settings (key goes into the password field only)
    prov.value = localStorage.getItem(LS.prov) || "openai";
    base.value = localStorage.getItem(LS.base) || PROVIDERS[prov.value].base;
    model.value = localStorage.getItem(LS.model) || PROVIDERS[prov.value].model;
    key.value = localStorage.getItem(LS.key) || "";
    if (key.value) { setStatus("Key saved in this browser ✓"); loadModels(false); }
  }

  function setNativeValue(node, value) {
    const proto = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) desc.set.call(node, value); else node.value = value;
    node.dispatchEvent(new Event("input", { bubbles: true }));
  }
  async function openOperatorBox() {
    const findBox = () => document.querySelector('input[placeholder*="Type an instruction"], textarea[placeholder*="Type an instruction"]');
    let box = findBox();
    if (!box) {
      const b = [...document.querySelectorAll("button")].find(x => x.textContent.trim() === "AI Operator");
      if (b) b.click();
      for (let i = 0; i < 30 && !box; i++) { await new Promise(r => setTimeout(r, 100)); box = findBox(); }
    }
    return box;
  }
  async function sendToOperator(cmd) {
    const box = await openOperatorBox();
    if (!box) return false;
    box.focus(); setNativeValue(box, cmd);
    await new Promise(r => setTimeout(r, 250));
    const send = [...document.querySelectorAll("button")].filter(x => x.textContent.trim() === "Send" && x.offsetParent !== null).pop();
    if (send) send.click();
    return true;
  }
  async function runInStudio(cmd) { return sendToOperator(cmd); }
  function scrapeResultAfter(cmd) {
    const t = document.body.innerText || "";
    const i = t.lastIndexOf(cmd);
    if (i < 0) return "";
    return t.slice(i + cmd.length, i + cmd.length + 320).replace(/^\s+/, "").trim();
  }
  async function clickYesIfDialog() {
    for (let i = 0; i < 20; i++) {
      const yes = [...document.querySelectorAll("*")].filter(x => x.children.length === 0 && x.textContent.trim() === "Yes" && x.offsetParent !== null);
      if (yes.length) { yes.forEach(x => { x.click(); if (x.parentElement) x.parentElement.click(); }); return true; }
      await new Promise(r => setTimeout(r, 250));
    }
    return false;
  }
  async function runAndCapture(cmd) {
    if (!(await sendToOperator(cmd))) return "(AI Operator box not found)";
    const maxMs = /template|new project/.test(cmd) ? 14000 : 9000;
    const start = Date.now(); let last = "";
    while (Date.now() - start < maxMs) {
      await new Promise(r => setTimeout(r, 600));
      await clickYesIfDialog();
      const s = scrapeResultAfter(cmd);
      if (s) last = s;
      if (s && !/working on it/i.test(s) && s.length > 2) return s.split("\n").filter(Boolean).slice(0, 3).join(" ");
    }
    return last ? last.split("\n").filter(Boolean).slice(0, 3).join(" ") : "(no operator reply captured)";
  }
  async function runSequence(cmd) {
    const parts = String(cmd).split(";").map(s => s.trim()).filter(Boolean);
    for (const part of parts) {
      await runInStudio(part);
      await new Promise(r => setTimeout(r, 2600));
      await clickYesIfDialog();
      await new Promise(r => setTimeout(r, 1200));
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
})();
