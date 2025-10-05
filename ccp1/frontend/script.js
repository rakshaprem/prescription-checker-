document.addEventListener("DOMContentLoaded", () => {
  // Only run if prescription scanner elements exist
  const uploadBox = document.getElementById("upload-box");
  if (!uploadBox) return; // Exit if not on index.html

  const imageInput = document.getElementById("image-input");
  const scanBtn = document.getElementById("scan-btn");

  const resultBox = document.getElementById("result-box");
  const output = document.getElementById("output");
  const detectedMedsPanel = document.getElementById("detected-meds");
  const medList = document.getElementById("med-list");
  const verdictPanel = document.getElementById("verdict");
  const interactionsPanel = document.getElementById("interactions");
  const interactionCards = document.getElementById("interaction-cards");

  const downloadBtn = document.getElementById("download-pdf");

  let selectedFile = null;

  const aliasMap = {
    paracetamol: "acetaminophen",
    dolo: "acetaminophen",
    crocin: "acetaminophen",
    combiflam: "ibuprofen",
    calpol: "acetaminophen",
  };

  const skipWords = new Set([
    "tab","tab.","cap","cap.","inj","inj.","syr","syr.",
    "tablet","capsule","mg","ml","mcg","gm",
    "hospital","clinic","address","phone","mobile",
    "doctor","dr","venue","op","no","room","road","st","street","lane",
    "hospitals","care","center","centre","city","pin","code",
    "rx","prescription","dept","age","sex","male","female"
  ]);

  function normalizeDrugName(name) {
    const lower = name.toLowerCase();
    const alias = aliasMap[lower] || lower;
    return alias.charAt(0).toUpperCase() + alias.slice(1);
  }

  async function fetchJsonSafe(url) {
    const res = await fetch(url);
    const text = await res.text();
    try { return JSON.parse(text); }
    catch { console.warn("Non-JSON response:", url, text); return null; }
  }

  function extractMedicineCandidates(text) {
    const candidates = [];
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

    for (const line of lines) {
      const lowerLine = line.toLowerCase();
      if (/hospital|clinic|address|road|street|lane|dr\.?|doctor|phone|mobile|pin|code|op no|dept/i.test(lowerLine))
        continue;

      const isMedLine = /(tab|cap|tablet|capsule|inj|syr|\bmg\b|\bml\b|\bmcg\b)/i.test(lowerLine);

      const words = line.split(/\s|,|;|\/|\|/)
        .map(w => w.replace(/[^a-zA-Z]/g, ""))
        .filter(Boolean);

      for (const raw of words) {
        const lower = raw.toLowerCase();
        if (raw.length <= 2 || skipWords.has(lower)) continue;
        if (isMedLine || /^[A-Z]/.test(raw)) {
          candidates.push(lower);
        }
      }
    }

    const normalized = [...new Set(candidates)].map(n => normalizeDrugName(n));
    return [...new Set(normalized)];
  }

  function showDetectedMedicines(meds) {
    detectedMedsPanel.classList.toggle("hidden", meds.length === 0);
    medList.innerHTML = "";
    meds.forEach(m => {
      const li = document.createElement("li");
      li.textContent = m;
      medList.appendChild(li);
    });
  }

  function generatePdfReport(text, meds, verdict, interactions = []) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    doc.setFontSize(18);
    doc.text("Prescription Safety Report", 14, 20);

    doc.setFontSize(12);
    doc.text("Extracted Text:", 14, 35);
    doc.setFont("courier", "normal");
    doc.text(text || "No text detected", 14, 42, { maxWidth: 180 });

    doc.setFont("helvetica", "normal");
    doc.text("Detected Medicines:", 14, 65);
    meds.forEach((m, i) => {
      doc.text(`- ${m}`, 20, 72 + i * 7);
    });

    let y = 72 + meds.length * 7 + 10;
    doc.setFontSize(14);
    doc.text("Verdict:", 14, y);
    y += 8;
    doc.setFontSize(12);
    doc.text(verdict, 20, y, { maxWidth: 170 });

    if (interactions.length > 0) {
      y += 12;
      doc.setFontSize(14);
      doc.text("Interactions:", 14, y);
      doc.setFontSize(11);

      interactions.forEach((p, i) => {
        y += 8;
        doc.text(`${i + 1}. ${p.a} + ${p.b}`, 20, y);
        y += 6;
        doc.text(`Severity: ${p.severity}`, 25, y);
        y += 6;
        doc.text(`Reason: ${p.reason}`, 25, y, { maxWidth: 160 });
      });
    }

    doc.save("Prescription_Report.pdf");
  }

  function enablePdfDownload(pairs = []) {
    downloadBtn.classList.remove("hidden");
    downloadBtn.onclick = () => {
      const text = output.textContent;
      const meds = Array.from(medList.querySelectorAll("li")).map(li => li.textContent);
      const verdictText = verdictPanel.innerText;
      generatePdfReport(text, meds, verdictText, pairs);
    };
  }

  // --- UI events ---
  uploadBox.addEventListener("click", () => imageInput.click());
  ["dragenter","dragover"].forEach(evt =>
    uploadBox.addEventListener(evt, e => { e.preventDefault(); e.stopPropagation(); })
  );
  ["dragleave","drop"].forEach(evt =>
    uploadBox.addEventListener(evt, e => { e.preventDefault(); e.stopPropagation(); })
  );
  uploadBox.addEventListener("drop", e => {
    const file = e.dataTransfer.files?.[0];
    if (file) {
      selectedFile = file;
      uploadBox.querySelector(".upload-title").textContent = `Selected: ${file.name}`;
    }
  });
  imageInput.addEventListener("change", e => {
    const file = e.target.files?.[0];
    if (file) {
      selectedFile = file;
      uploadBox.querySelector(".upload-title").textContent = `Selected: ${file.name}`;
    }
  });

  // --- Main flow ---
  scanBtn.addEventListener("click", async () => {
    if (!selectedFile) { alert("Upload a prescription first."); return; }
    resultBox.classList.remove("hidden");
    output.textContent = "Extracting text, please wait...";
    verdictPanel.classList.add("hidden");
    interactionsPanel.classList.add("hidden");
    detectedMedsPanel.classList.add("hidden");

    try {
      const { data: { text } } = await Tesseract.recognize(selectedFile, "eng", { logger: m => console.log(m) });
      output.textContent = text?.trim() || "(No text detected)";
      const meds = extractMedicineCandidates(text);
      showDetectedMedicines(meds);

      // --- simple verdict ---
      if (meds.length < 2) { 
        verdictPanel.innerHTML = "Need at least 2 medicines.";
        verdictPanel.classList.remove("hidden");
        enablePdfDownload();
        return;
      }

      const resolved = [];
      for (const med of meds) {
        const data = await fetchJsonSafe(`https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(med)}`);
        const rxcui = data?.idGroup?.rxnormId?.[0];
        if (rxcui) resolved.push({ name: med, id: rxcui });
      }

      if (resolved.length < 2) {
        verdictPanel.innerHTML = "Could not resolve 2 medicines.";
        verdictPanel.classList.remove("hidden");
        enablePdfDownload();
        return;
      }

      const ids = resolved.map(r => r.id).join("+");
      const interData = await fetchJsonSafe(`https://rxnav.nlm.nih.gov/REST/interaction/list.json?rxcuis=${ids}`);
      const pairs = [];
      if (interData?.fullInteractionTypeGroup) {
        interData.fullInteractionTypeGroup.forEach(group => {
          group.fullInteractionType?.forEach(type => {
            type.interactionPair?.forEach(pair => {
              const a = pair?.interactionConcept?.[0]?.minConceptItem?.name;
              const b = pair?.interactionConcept?.[1]?.minConceptItem?.name;
              const severity = pair?.severity;
              const reason = pair?.description;
              if (a && b) pairs.push({ a,b,severity,reason });
            });
          });
        });
      }

      if (pairs.length === 0) {
        verdictPanel.innerHTML = "✅ Safe to take together";
        verdictPanel.classList.remove("hidden");
        interactionsPanel.classList.add("hidden");
        enablePdfDownload();
      } else {
        verdictPanel.innerHTML = "⚠️ Interactions detected!";
        verdictPanel.classList.remove("hidden");
        interactionsPanel.classList.remove("hidden");
        interactionCards.innerHTML = "";
        pairs.forEach(p => {
          const card = document.createElement("div");
          card.className = "card";
          card.innerHTML = `<div>${p.a} + ${p.b}</div><div>Severity: ${p.severity}</div><div>${p.reason}</div>`;
          interactionCards.appendChild(card);
        });
        enablePdfDownload(pairs);
      }

    } catch (err) {
      output.textContent = "Error: " + err.message;
      verdictPanel.innerHTML = "❌ Error processing prescription.";
      verdictPanel.classList.remove("hidden");
      enablePdfDownload();
    }
  });
});
