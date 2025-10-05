document.addEventListener("DOMContentLoaded", () => {
  // ---- DOM Elements ----
  const chatHeader = document.getElementById("chat-header");
  const chatBody = document.getElementById("chat-body");
  const chatMessages = document.getElementById("chat-messages");
  const chatInput = document.getElementById("chat-input");
  const chatSend = document.getElementById("chat-send");

  // ---- Show/Hide Chat Body ----
  chatHeader.addEventListener("click", () => {
    chatBody.classList.toggle("hidden");
  });

  // ---- Add message to chat ----
  function addMessage(text, sender = "bot") {
    const msg = document.createElement("div");
    msg.className = `msg ${sender}`;
    msg.textContent = text;
    chatMessages.appendChild(msg);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  // ---- Normalize medicine names ----
  function normalizeDrugName(name) {
    const aliasMap = {
      paracetamol: "Acetaminophen",
      dolo: "Acetaminophen",
      crocin: "Acetaminophen",
      combiflam: "Ibuprofen",
      calpol: "Acetaminophen"
    };
    const lower = name.toLowerCase();
    const alias = aliasMap[lower] || lower;
    return alias.charAt(0).toUpperCase() + alias.slice(1);
  }

  // ---- Disease to medicines database ----
  const diseaseDatabase = {
    fever: ["Paracetamol", "Ibuprofen", "Acetaminophen"],
    cold: ["Cetirizine", "Levocetirizine", "Paracetamol"],
    headache: ["Aspirin", "Paracetamol", "Ibuprofen"],
    migraine: ["Sumatriptan", "Naproxen", "Paracetamol"],
    cough: ["Dextromethorphan", "Ambroxol", "Guaifenesin"],
    sorethroat: ["Paracetamol", "Azithromycin", "Warm saline gargle"],
    flu: ["Oseltamivir", "Paracetamol", "Ibuprofen"],
    allergy: ["Cetirizine", "Loratadine", "Levocetirizine"],
    asthma: ["Salbutamol", "Montelukast", "Budesonide"],
    bronchitis: ["Amoxicillin", "Salbutamol", "Paracetamol"],
    pneumonia: ["Azithromycin", "Amoxicillin", "Ceftriaxone"],
    diarrhea: ["ORS", "Zinc tablets", "Ciprofloxacin"],
    constipation: ["Lactulose", "Bisacodyl", "Isabgol husk"],
    acidity: ["Omeprazole", "Pantoprazole", "Ranitidine"],
    ulcer: ["Omeprazole", "Sucralfate", "Pantoprazole"],
    gastritis: ["Pantoprazole", "Domperidone", "Omeprazole"],
    vomiting: ["Ondansetron", "Domperidone", "Metoclopramide"],
    hypertension: ["Amlodipine", "Losartan", "Atenolol"],
    diabetes: ["Metformin", "Glimepiride", "Insulin"],
    cholesterol: ["Atorvastatin", "Rosuvastatin", "Simvastatin"],
    thyroid: ["Levothyroxine", "Carbimazole", "Propylthiouracil"],
    arthritis: ["Ibuprofen", "Diclofenac", "Naproxen"],
    anemia: ["Iron tablets", "Folic acid", "Vitamin B12"],
    acne: ["Clindamycin gel", "Adapalene", "Doxycycline"],
    malaria: ["Chloroquine", "Artemether-Lumefantrine", "Primaquine"],
    dengue: ["Paracetamol", "ORS (avoid NSAIDs like Ibuprofen)"],
    typhoid: ["Cefixime", "Azithromycin", "Ceftriaxone"],
    covid19: ["Paracetamol", "Vitamin C", "Zinc"]
  };

  // ---- Handle user query ----
  async function handleChat(query) {
    const lower = query.toLowerCase();

    // App info
    if (lower.includes("what is this app")) {
      addMessage("This app checks prescription safety using OCR and drug interaction data.");
      return;
    }

    // Medicine info
    if (lower.startsWith("what is ")) {
      const drug = lower.replace("what is ", "").trim();
      if (drug) {
        addMessage(`Searching info about ${drug}...`);
        try {
          const res = await fetch(`https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(drug)}`);
          const data = await res.json();
          const rxcui = data.idGroup?.rxnormId?.[0];
          if (rxcui) {
            const detailRes = await fetch(`https://rxnav.nlm.nih.gov/REST/rxcui/${rxcui}/property.json?propName=RxNorm%20Name`);
            const detailData = await detailRes.json();
            const name = detailData?.propConceptGroup?.propConcept?.[0]?.propValue;
            addMessage(`${drug} is also known as: ${name || "Unknown"}`);
          } else {
            addMessage(`I couldn't find details about ${drug}.`);
          }
        } catch {
          addMessage("Error fetching drug details.");
        }
        return;
      }
    }

    // Disease medicine suggestion (robust matching)
    const diseaseFound = Object.keys(diseaseDatabase).find(key => {
      const keyWords = key.toLowerCase().split(/\s+/);
      const inputWords = lower.split(/\s+/);
      return inputWords.some(w => keyWords.includes(w));
    });

    if (diseaseFound) {
      addMessage(`Common medicines for ${diseaseFound} are: ${diseaseDatabase[diseaseFound].join(", ")}.`);
      return;
    }

    // Drug interactions
    if (lower.includes("can i take") || lower.includes("with")) {
      const words = lower.replace(/[^a-z\s]/g, "").split(/\s+/);
      const meds = words.filter(w => w.length > 3);
      if (meds.length >= 2) {
        const med1 = normalizeDrugName(meds[meds.length - 2]);
        const med2 = normalizeDrugName(meds[meds.length - 1]);
        addMessage(`Checking interaction between ${med1} and ${med2}...`);

        try {
          const fetchRxcui = async (name) => {
            const res = await fetch(`https://rxnav.nlm.nih.gov/REST/rxcui.json?name=${encodeURIComponent(name)}`);
            const data = await res.json();
            return data.idGroup?.rxnormId?.[0] || null;
          };

          const id1 = await fetchRxcui(med1);
          const id2 = await fetchRxcui(med2);

          if (!id1 || !id2) {
            addMessage("Sorry, I couldn't find one or both medicines in RxNorm.");
            return;
          }

          const res = await fetch(`https://rxnav.nlm.nih.gov/REST/interaction/list.json?rxcuis=${id1}+${id2}`);
          const data = await res.json();

          if (data.fullInteractionTypeGroup) {
            let reply = "";
            data.fullInteractionTypeGroup.forEach(group => {
              group.fullInteractionType.forEach(type => {
                type.interactionPair.forEach(pair => {
                  reply += `⚠️ ${pair.interactionConcept[0].minConceptItem.name} + ${pair.interactionConcept[1].minConceptItem.name}\nSeverity: ${pair.severity}\nReason: ${pair.description}\n\n`;
                });
              });
            });
            addMessage(reply.trim());
          } else {
            addMessage("✅ No major interactions found. They seem safe together.");
          }
        } catch {
          addMessage("Error checking interactions.");
        }
        return;
      }
    }

    // Default fallback
    addMessage(
      "I can answer questions like:\n" +
      "- What is Paracetamol?\n" +
      "- Medicine for fever?\n" +
      "- Can I take Paracetamol with Cetirizine?\n" +
      "- What is this app?"
    );
  }

  // ---- Send button click ----
  chatSend.addEventListener("click", () => {
    const text = chatInput.value.trim();
    if (!text) return;
    addMessage(text, "user");
    chatInput.value = "";
    handleChat(text);
  });

  // ---- Enter key support ----
  chatInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") chatSend.click();
  });
});
