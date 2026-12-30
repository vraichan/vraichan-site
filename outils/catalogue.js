/* Fabrique js/catalogue.js (prix et règles du panier du site) à partir du catalogue de l'appli, seule source des prix.
   À relancer après chaque changement de prix ou de produit dans vraichan-app :
   NODE_PATH=<dossier avec jsdom>/node_modules node outils/catalogue.js ../vraichan-app/docs/index.html */
const { JSDOM } = require("jsdom"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const w = new JSDOM(fs.readFileSync(process.argv[2], "utf8"), { url: "https://vraichan.github.io/vraichan-app/", runScripts: "dangerously", pretendToBeVisual: true, beforeParse(w) { w.fetch = () => new Promise(() => {}); w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {}; } }).window;
const d = JSON.parse(w.eval(`JSON.stringify({R:REGLES,M:MARQUES_MIN,p:Object.keys(quantites).filter(function(k){return k.indexOf("btp_")===0}).map(function(k){return quantites[k]}).map(function(i){var p=i.produit,o={u:p.unite,s:p.pas,m:p.marque};
 if(p.prix)o.p=p.prix;if(p.gros)o.g=p.gros;if(p.pal)o.l=p.pal;if(p.indic)o.i=p.indic;if(p.sac)o.k=p.sac;if(p.min)o.n=p.min;if(p.ciment)o.c=1;if(p.camionSeul)o.b=1;if(aConfirmer(i))o.x=1;return [p.nom,o]})})`));
const marques = [...new Set(d.p.map(x => x[1].m))], cat = {};
d.p.forEach(([n, o]) => { if (cat[n]) throw new Error("nom en double : " + n); if (/[|~]/.test(n)) throw new Error("nom refusé : " + n); o.m = marques.indexOf(o.m); cat[n] = o; });
const js = "/* Fichier fabriqué par outils/catalogue.js : ne pas modifier à la main. */\nwindow.VRCAT=" + JSON.stringify({ R: d.R, M: d.M, m: marques, p: cat }) + ";\n";
fs.writeFileSync(path.join(__dirname, "../js/catalogue.js"), js);
console.log(Object.keys(cat).length + " produits, version " + crypto.createHash("md5").update(js).digest("hex").slice(0, 6));
