// ----------------- Helpers -----------------
  // Safe Decimal wrapper
  const D = (x) => (x instanceof Decimal ? x : new Decimal(x));

  // Format numbers:
  // <1e6 -> "1,234"
  // 1e6 .. <1e15 -> "1.23e9" (exponential)
  // >=1e15 -> "1.23^9" style (mantissa^exponent)
  function format(x) {
    try {
      const d = D(x);
      if (d.lt(1e6)) return d.toNumber().toLocaleString();
      if (d.lt(D(1e15))) return d.toExponential(2).replace("+", "");
      // parse toExponential to make mant^exp (safe fallback)
      const s = d.toExponential(2); // "1.23e+45"
      const m = s.match(/^([0-9]*\.?[0-9]+)e([+-]?\d+)$/i);
      if (m) return `${parseFloat(m[1]).toFixed(2)}^${parseInt(m[2], 10)}`;
      return s;
    } catch (e) {
      return String(x);
    }
  }

  // ----------------- Core state -----------------
  let money = new Decimal(0);
  let inventory = {};
  let playerShards = {};       // Player inventory shards
  let shopStock = {};
  let rngLuck = 0.00;          // RNG Luck, modifies luck
  let selectedOre = null;      // { oreName, index } when modal is open

  // Merchant
  let merchantCoins = new Decimal(0);
  let merchantStock = [];      // array of {name,cost,type}

  // Prestige state
  let currentPrestige = -1;    // -1 none, 0 Iron ... 4 Rainbow
  let sellMultiplier = 1.00;   // multiplies sell value
  
  // Weight luck booster
  let weightLuck = 0.00;       // 0..1  (each Weight Booster Amulet adds +0.5)

  // ========= Ores (100% total chance) =========
const ores = [
  { name: "Pebble", value: new Decimal(1), chance: 0.2000 },         // 20.00%
  { name: "Stone", value: new Decimal(2), chance: 0.1600 },          // 16.00%
  { name: "Searock", value: new Decimal(4), chance: 0.1200 },        // 12.00%
  { name: "Coral Stone", value: new Decimal(10), chance: 0.0900 },   // 9.00%
  { name: "Lapis Lazuli", value: new Decimal(20), chance: 0.0700 },  // 7.00%
  { name: "Yellowstone", value: new Decimal(25), chance: 0.0600 },   // 6.00%
  { name: "Quartz", value: new Decimal(50), chance: 0.0400 },        // 4.00%
  { name: "Amber", value: new Decimal(75), chance: 0.0300 },         // 3.00%
  { name: "Jade", value: new Decimal(250), chance: 0.0075 },         // 0.75%
  { name: "Diamond", value: new Decimal(100), chance: 0.0200 },      // 2.00%
  { name: "Onyx", value: new Decimal(1000), chance: 0.0005 },        // 0.05%
  { name: "Redstone", value: new Decimal(30), chance: 0.0700 },      // 7.00%
  { name: "Obsidian", value: new Decimal(200), chance: 0.0100 },     // 1.00%
  { name: "Golden Quartz", value: new Decimal(500), chance: 0.0005 },// 0.05%
  { name: "Daffodilstone", value: new Decimal(1000), chance: 0.0003 },// 0.03%
  { name: "Emberstone", value: new Decimal(850), chance: 0.0004 },   // 0.04%
  { name: "Ring Meteorite", value: new Decimal(2000), chance: 0.00005 },// 0.005%
  { name: "Painite", value: new Decimal(2500), chance: 0.000025 },   // 0.0025%
  { name: "Alexandrite", value: new Decimal(5000), chance: 0.000001 } // 0.0001%
];

  // ----------------- Mutations -----------------
  // Added Raytouched and Antimatter here
  const standardMutations = {
    Polished: 1.5, Rusty: 2, Frozen: 3,
    Glimmering: 5, Burnt: 2.5, Fire: 5, Heavenly: 10,
    Raytouched: 100, Antimatter: 500
  };
  const sizeMutations = { Huge: 2, Giant: 5 };
  const materialMutations = { Rainbow: 20, Gold: 10, Silver: 5, Bronze: 2 };

  // ----------------- Shop data -----------------
  const shopData = {
    Polished:{ cost:1000, chance:1.00 }, Rusty:{ cost:1500, chance:0.75 },
    Burnt:{ cost:3000, chance:0.50 }, Frozen:{ cost:5000, chance:0.30 },
    Fire:{ cost:7000, chance:0.15 }, Glimmering:{ cost:10000, chance:0.10 },
    Heavenly:{ cost:30000, chance:0.04 }, Huge:{ cost:2000, chance:0.70 },
    Giant:{ cost:5000, chance:0.10 }, Rainbow:{ cost:50000, chance:0.02 },
    Gold:{ cost:25000, chance:0.08 }, Silver:{ cost:10000, chance:0.15 },
    Bronze:{ cost:5000, chance:0.80 }
  };
  const refreshInterval = 1000*30; // 2 minutes
  let shopCountdown = refreshInterval / 1000; // seconds left

  // ----------------- Merchant items -----------------
  // merchantDefinitions: name, label, cost (in MC), spawn chance, type
const merchantDefinitions = [
  { name: "Rainbow", label: "Rainbow Shard", cost: 2, spawn: 0.5, type:"shard" },
  { name: "Raytouched", label: "Raytouched Shard", cost: 5, spawn: 0.25, type:"shard" },
  { name: "CloverAmulet", label: "Clover Amulet", cost: 8, spawn: 0.10, type:"amulet" },
  { name: "Antimatter", label: "Antimatter Shard", cost: 15, spawn: 0.05, type:"shard" },
  { name: "WeightBooster", label: "Weight Booster Amulet", cost: 10, spawn: 0.15, type:"amulet" }
];
  const merchantRefreshInterval = 1000*60*2; // 2 minutes
  let merchantCountdown = merchantRefreshInterval / 1000;

  // ----------------- Prestige tiers -----------------
  const prestiges = [
    { // 0
      name: "Iron Prestige",
      cost: new Decimal(1_000_000),
      rewards: () => giveShard("Heavenly", 5),
      sellBoost: 1.00,
      luck: 0.00
    },
    { // 1
      name: "Bronze Prestige",
      cost: new Decimal(5_000_000),
      rewards: () => { giveShard("Rainbow",2); giveShard("Giant",2); giveShard("Heavenly",2); },
      sellBoost: 1.25,
      luck: 0.25
    },
    { // 2
      name: "Silver Prestige",
      cost: new Decimal(10_000_000),
      rewards: () => { giveShard("Rainbow",5); giveShard("Giant",5); giveShard("Heavenly",5); },
      sellBoost: 1.40,
      luck: 0.50
    },
    { // 3
      name: "Gold Prestige",
      cost: new Decimal(20_000_000),
      rewards: () => { giveShard("Rainbow",15); },
      sellBoost: 1.50,
      luck: 0.75
    },
    { // 4
      name: "Rainbow Prestige",
      cost: new Decimal(100_000_000),
      rewards: () => { giveShard("Rainbow",20); },
      sellBoost: 2,
      luck: 1
    }
  ];

  // ----------------- Helpers -----------------
  function giveShard(type, amount) {
    if (!playerShards[type]) playerShards[type] = 0;
    playerShards[type] += amount;
  }

  // ----------------- Weight system -----------------
  function rollWeight() {
  const weightTiers = [
    { chance: 0.90, min: 1,   max: 5   },   // Common
    { chance: 0.05, min: 6,   max: 15  },   // Rare
    { chance: 0.03, min: 16,  max: 39  },   // Epic
    { chance: 0.01, min: 40,  max: 99  },   // Legendary
    { chance: 0.0075, min: 100, max: 199 },// Mythical
    { chance: 0.0025, min: 200, max: 250 }  // Maximum
  ];

  // base roll
  let roll = Math.random();

  // apply weightLuck bias: reduces exponent toward 0, which pushes roll upward (rarer)
  // weightLuck expected 0..∞ (each booster adds +0.5). We clamp exponent reasonably.
  const maxBias = Math.min(1, weightLuck); // prevent insane bias; you can tweak
  const exponent = Math.max(0.05, 1 - maxBias * 0.8); // exponent in (0.05..1]
  roll = Math.pow(roll, exponent);

  // pick tier
  let cumulative = 0;
  for (const tier of weightTiers) {
    cumulative += tier.chance;
    if (roll < cumulative) {
      const w = tier.min + Math.random() * (tier.max - tier.min);
      return +w.toFixed(2);
    }
  }

  // fallback: last tier
  const last = weightTiers[weightTiers.length - 1];
  const w = last.min + Math.random() * (last.max - last.min);
  return +w.toFixed(2);
}

  // ----------------- RNG ore with luck bias -----------------
  function rngOre() {
    let roll = Math.random();
    let exponent = Math.max(0.2, 1 - rngLuck * 0.8);
    roll = Math.pow(roll, exponent);

    let cumulative = 0;
    for (let base of ores) {
      cumulative += base.chance;
      if (roll < cumulative) {
        return {
          name: base.name,
          value: D(base.value),
          chance: base.chance,
          weight: rollWeight(),
          standardMutations: [],
          sizeMutation: null,
          materialMutation: null,
          favorite: false
        };
      }
    }
    // fallback
    const b = ores[0];
    return {
      name: b.name,
      value: D(b.value),
      chance: b.chance,
      weight: rollWeight(),
      standardMutations: [],
      sizeMutation: null,
      materialMutation: null,
      favorite: false
    };
  }

  // ----------------- Core actions -----------------
  function mine() {
    const ore = rngOre();
    if (!inventory[ore.name]) inventory[ore.name] = [];
    inventory[ore.name].push(ore);
    updateInventory(); saveGame();
  }

  function sellAll() {
    let total = new Decimal(0);
    for (let oreName in inventory) {
      let kept = [];
      for (let ore of inventory[oreName]) {
        if (ore.favorite) kept.push(ore);
        else total = total.add(getOreValue(ore));
      }
      inventory[oreName] = kept;
    }
    money = money.add(total);
    updateMoney(); updateInventory(); saveGame();
  }

  function sellOre(oreName, index) {
    const ore = inventory[oreName][index];
    money = money.add(getOreValue(ore));
    inventory[oreName].splice(index,1);
    updateMoney(); updateInventory(); saveGame();
  }

  // ----------------- Value calc -----------------
  function getOreValue(ore) {
    let value = D(ore.value);
    const w = (typeof ore.weight === "number") ? ore.weight : 1;
    value = value.mul(w * 2);
    for (let s of ore.standardMutations) value = value.mul(standardMutations[s]);
    if (ore.sizeMutation) value = value.mul(sizeMutations[ore.sizeMutation]);
    if (ore.materialMutation) value = value.mul(materialMutations[ore.materialMutation]);
    return value.mul(sellMultiplier);
  }

  // ----------------- Favorite -----------------
  function toggleFavorite(oreName,index){
    let ore=inventory[oreName][index];
    ore.favorite=!ore.favorite;
    updateInventory(); saveGame();
  }

  // ----------------- Mutate modal -----------------
  function openMutationModal(oreName,index){
    selectedOre={ oreName,index };
    const ore=inventory[oreName][index];
    const div=document.getElementById("mutationOptions");
    div.innerHTML="";
    let added = false;

    // Standard
    let stdHtml="";
    for (let s in standardMutations){
      if(playerShards[s]>0){
        stdHtml+=`<button onclick="applyMutation('${s}','standard')">${s} (${playerShards[s]})</button>`;
        added = true;
      }
    }
    if(stdHtml) div.innerHTML+=`<h4>Standard</h4>${stdHtml}`;

    // Size
    let sizeHtml="";
    for (let s in sizeMutations){
      if(!ore.sizeMutation && playerShards[s]>0){
        sizeHtml+=`<button onclick="applyMutation('${s}','size')">${s} (${playerShards[s]})</button>`;
        added = true;
      }
    }
    if(sizeHtml) div.innerHTML+=`<h4>Size</h4>${sizeHtml}`;

    // Material
    let matHtml="";
    for (let s in materialMutations){
      if(!ore.materialMutation && playerShards[s]>0){
        matHtml+=`<button onclick="applyMutation('${s}','material')">${s} (${playerShards[s]})</button>`;
        added = true;
      }
    }
    if(matHtml) div.innerHTML+=`<h4>Material</h4>${matHtml}`;

    if (!added) {
      div.innerHTML = "<p>No available shards!</p><button onclick=\"goToShop()\">Go to Shop</button>";
    }

    document.getElementById("mutationModal").style.display="block";
  }

  function applyMutation(type,category){
    const {oreName,index}=selectedOre;
    let ore=inventory[oreName][index];
    if(!playerShards[type]||playerShards[type]<=0) {
      alert("No shards left!");
      return;
    }
    if(category==="standard"){ ore.standardMutations.push(type); }
    else if(category==="size"){ if(ore.sizeMutation){ alert("This ore already has a size mutation!"); return; } ore.sizeMutation=type; }
    else if(category==="material"){ if(ore.materialMutation){ alert("This ore already has a material mutation!"); return; } ore.materialMutation=type; }
    playerShards[type]--;
    closeModal(); updateInventory(); updatePlayerShards(); saveGame();
  }

  function closeModal(){ document.getElementById("mutationModal").style.display="none"; }
  function goToShop(){ closeModal(); openTab('shop'); }

  // ----------------- Shop -----------------
  function refreshShop(){
    shopStock={};
    for(let type in shopData){
      if(Math.random()<shopData[type].chance) shopStock[type]=Math.floor(Math.random()*3)+1;
    }
    if(!shopStock["Polished"]) shopStock["Polished"]=Math.floor(Math.random()*3)+1;
    shopCountdown = refreshInterval / 1000; // reset countdown
    updateShop();
  }

  function buyShard(type){
    if(!shopStock[type]||shopStock[type]<=0)return alert("Out of stock!");
    if(money.lessThan(shopData[type].cost))return alert("Not enough money!");
    money=money.sub(shopData[type].cost);
    shopStock[type]--;
    if(!playerShards[type])playerShards[type]=0;
    playerShards[type]++;
    updateMoney(); updatePlayerShards(); updateShop(); saveGame();
  }

  function updateShop(){
    const div=document.getElementById("shopContent"); div.innerHTML="";
    for(let type in shopStock){
      if(shopStock[type]>0){
        div.innerHTML+=`<p>${type} Shard (Stock:${shopStock[type]}) - Cost: ${format(shopData[type].cost)}
          <button onclick="buyShard('${type}')">Buy</button></p>`;
      }
    }
    if(Object.keys(shopStock).length===0)div.innerHTML+="<p>No shards available.</p>";
  }

  // ----------------- Merchant: buy coin / refresh / buy item -----------------
  function buyMerchantCoin(){
    const cost = D(5_000_000);
    if (money.lessThan(cost)) return alert("Not enough money!");
    money = money.sub(cost);
    merchantCoins = merchantCoins.add(1);
    updateMoney(); updateMerchant(); saveGame();
  }

  function refreshMerchant(){
    merchantStock = [];
    for (let def of merchantDefinitions) {
      if (Math.random() < def.spawn) merchantStock.push(def);
    }
    merchantCountdown = merchantRefreshInterval / 1000;
    updateMerchant();
  }

  function buyMerchantItem(idx){
  const item = merchantStock[idx];
  if (!item) return alert("Item not available.");
  if (merchantCoins.lessThan(item.cost)) return alert("Not enough Merchant Coins!");
  merchantCoins = merchantCoins.sub(item.cost);

  // Effects
  if (item.name === "CloverAmulet") {
    rngLuck = Math.min(1, rngLuck + 0.5); // +50% ore luck
    alert("You bought a Clover Amulet! Ore luck +50%.");
  } else if (item.name === "WeightBooster") {
    weightLuck = Math.min(10, weightLuck + 0.5); // +0.5 weight-luck per amulet (caps plentifully)
    alert("You bought a Weight Booster Amulet! Weight luck +50%.");
  } else {
    // shard names map: Rainbow, Raytouched, Antimatter, ...
    giveShard(item.name, 1);
    alert(item.label + " granted!");
  }

  // remove the item from stock (single purchase)
  merchantStock.splice(idx, 1);
  updateMerchant(); updatePlayerShards(); saveGame();
}

  function updateMerchant(){
    document.getElementById("merchantCoins").textContent = format(merchantCoins);
    const ul = document.getElementById("merchantStock");
    ul.innerHTML = "";
    if (merchantStock.length === 0) {
      ul.innerHTML = "<li>(No merchant items right now)</li>";
      return;
    }
    merchantStock.forEach((it, idx) => {
      const li = document.createElement("li");
      li.innerHTML = `${it.label} — Cost: ${it.cost} 🪙 <button onclick="buyMerchantItem(${idx})">Buy</button>`;
      ul.appendChild(li);
    });
  }

  // ----------------- Prestige -----------------
  function tryPrestige(){
    const next = prestiges[currentPrestige+1];
    if(!next) return alert("Max prestige reached!");
    if(money.lessThan(next.cost)) return alert("Not enough money to prestige.");
    if(!confirm(`Prestige to ${next.name}? This resets your money and inventory.\nRewards are applied immediately.`)) return;

    // Reset progress, grant rewards, update boosts
    money = new Decimal(0);
    inventory = {};
    next.rewards();
    sellMultiplier = next.sellBoost;
    rngLuck = next.luck;
    currentPrestige++;

    updateMoney(); updateInventory(); updatePlayerShards();
    updatePrestigePanel(); saveGame();
  }

  function prestigeName(){
    return currentPrestige < 0 ? "None" : prestiges[currentPrestige].name;
  }

  function updatePrestigePanel(){
    document.getElementById("prestigeLabel").textContent = prestigeName();
    document.getElementById("sellBoostLabel").textContent = "x"+sellMultiplier.toFixed(2);
    document.getElementById("luckLabel").textContent = Math.round(rngLuck*100)+"%";

    const box = document.getElementById("prestigeBox");
    const next = prestiges[currentPrestige+1];
    if(next){
      box.innerHTML = `
        <p><strong>Next:</strong> ${next.name} — Cost: ${format(next.cost)}</p>
        <button onclick="tryPrestige()">Prestige</button>
      `;
    } else {
      box.innerHTML = `<p><strong>Max Prestige Reached 🌈</strong></p>`;
    }
  }

  // ----------------- Save/load/reset -----------------
  function saveGame() {
  const saveData = {
    money: money.toString(),
    inventory: inventory,
    playerShards: playerShards,
    currentPrestige,
    sellMultiplier,
    rngLuck,
    merchantCoins: merchantCoins.toString(),
    weightLuck // add this
  };
  localStorage.setItem("rngSave", JSON.stringify(saveData));
}

  function ensureWeightsOnInventory(){
    for (let oreName in inventory) {
      inventory[oreName].forEach(ore => {
        if (ore.weight === undefined) ore.weight = rollWeight();
      });
    }
  }

  function loadGame() {
  const raw = localStorage.getItem("rngSave");
  if (!raw) { updatePrestigePanel(); return; }
  try {
    const data = JSON.parse(raw);
    money = new Decimal(data.money || 0);
    inventory = data.inventory || {};
    playerShards = data.playerShards || {};
    currentPrestige = (typeof data.currentPrestige === "number") ? data.currentPrestige : -1;
    sellMultiplier = (typeof data.sellMultiplier === "number") ? data.sellMultiplier : 1.00;
    rngLuck = (typeof data.rngLuck === "number") ? data.rngLuck : 0.00;
    merchantCoins = new Decimal(data.merchantCoins || 0);
    weightLuck = (typeof data.weightLuck === "number") ? data.weightLuck : 0.00; // restore

    ensureWeightsOnInventory();

    updateMoney(); updateInventory(); updatePlayerShards(); updatePrestigePanel(); updateMerchant();
  } catch (e) {
    console.error("Save data corrupted:", e);
    updatePrestigePanel();
  }
}

  function resetGame() {
    if (!confirm("Are you sure? This will erase your save!")) return;
    localStorage.removeItem("rngSave");
    money = new Decimal(0);
    inventory = {};
    playerShards = {};
    merchantCoins = new Decimal(0);
    currentPrestige = -1;
    sellMultiplier = 1.00;
    rngLuck = 0.00;
    updateMoney(); updateInventory(); updatePlayerShards(); updatePrestigePanel(); updateMerchant();
  }

  // ----------------- UI Updates -----------------
  function updateMoney(){ document.getElementById("money").textContent = format(money); }
  function updatePlayerShards(){
    const div=document.getElementById("playerShards"); div.innerHTML="";
    const keys = Object.keys(playerShards).filter(k => playerShards[k]>0).sort();
    if(keys.length===0){ div.innerHTML="<p>(None)</p>"; return; }
    keys.forEach(s => { div.innerHTML+=`<p>${s}: ${playerShards[s]}</p>`; });
  }

  function updateInventory(){
    const invDiv=document.getElementById("inventoryList");
    invDiv.innerHTML="";
    for(let oreName in inventory){
      inventory[oreName].forEach((ore,index)=>{
        const value=getOreValue(ore);
        const mutations=[];
        if(ore.standardMutations.length>0)mutations.push("Standards: "+ore.standardMutations.join(", "));
        if(ore.sizeMutation)mutations.push("Size: "+ore.sizeMutation);
        if(ore.materialMutation)mutations.push("Material: "+ore.materialMutation);
        const w = (typeof ore.weight === 'number') ? ore.weight.toFixed(2) : (ore.weight ?? "1.00");
        invDiv.innerHTML+=`<p class="mutated ${ore.favorite?'favorite':''}">
          ${oreName} (${w}kg, Value: ${format(value)}) [${mutations.join(" | ")||"No mutations"}]
          <button onclick="openMutationModal('${oreName}',${index})">Mutate</button>
          <button onclick="toggleFavorite('${oreName}',${index})">⭐</button>
          <button onclick="sellOre('${oreName}',${index})">Sell 💰</button>
        </p>`;
      });
    }
  }

  // ----------------- Tabs -----------------
  // ---------- openTab (safe) ----------
function openTab(tabId){
  // hide all tab content
  document.querySelectorAll(".tab-content").forEach(div=>div.style.display="none");
  // show requested tab
  const el = document.getElementById(tabId);
  if (el) el.style.display = "block";

  // update active button style using the id naming convention "tab-<tabId>"
  document.querySelectorAll("#tabs button").forEach(b=>b.classList.remove("active"));
  const btn = document.getElementById("tab-" + tabId);
  if (btn) btn.classList.add("active");
}

// ---------- attach event listeners after DOM is ready ----------
document.addEventListener("DOMContentLoaded", () => {
  // Tabs — these ids must exist in the HTML
  const tabs = ["game","inventory","shop","merchant"];
  tabs.forEach(t => {
    const el = document.getElementById("tab-" + t);
    if (el) el.addEventListener("click", () => openTab(t));
  });

  // Core buttons (if present)
  const mineBtn = document.getElementById("mineBtn");
  if (mineBtn) mineBtn.addEventListener("click", mine);

  const sellAllBtn = document.getElementById("sellAllBtn");
  if (sellAllBtn) sellAllBtn.addEventListener("click", sellAll);

  const resetBtn = document.getElementById("resetBtn");
  if (resetBtn) resetBtn.addEventListener("click", resetGame);

  // Mutation modal close if present
  const mmClose = document.querySelector(".modal .close");
  if (mmClose) mmClose.addEventListener("click", closeModal);

  // initial UI state
  updateMoney();
  updatePlayerShards();
  updateInventory();
  updateShop();
  updateMerchant();
  updatePrestigePanel();
});

  // ----------------- Shop countdown tick -----------------
  setInterval(() => {
    shopCountdown--;
    if (shopCountdown <= 0) {
      refreshShop();
      shopCountdown = refreshInterval / 1000;
    }
    const el = document.getElementById("shopTimer");
    if (el) el.textContent = shopCountdown + "s";
  }, 1000);

  // ----------------- Merchant countdown tick -----------------
  setInterval(() => {
    merchantCountdown--;
    if (merchantCountdown <= 0) {
      refreshMerchant();
      merchantCountdown = merchantRefreshInterval / 1000;
    }
    const el = document.getElementById("merchantTimer");
    if (el) el.textContent = merchantCountdown + "s";
  }, 1000);

  // ----------------- Init -----------------
  loadGame();
  refreshShop();
  refreshMerchant();
  setInterval(refreshShop, refreshInterval);
  setInterval(refreshMerchant, merchantRefreshInterval);
  setInterval(saveGame, 10000);