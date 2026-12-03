const fs = require('fs');
const path = require('path');
const config = require('../config');

const DATA_DIR = path.join(process.cwd(), 'data');

let client = null;
let database = null;
let mongo = false;
let initPromise = null;
let hooksSet = false;

const cache = new Map();   // nombre -> valor (objeto/arreglo)
const timers = new Map();  // nombre -> temporizador de guardado

const clone = (v) => JSON.parse(JSON.stringify(v));

async function init() {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    // ---------- Modo MongoDB ----------
    if (config.mongo.uri) {
      try {
        const { MongoClient } = require('mongodb');
        client = new MongoClient(config.mongo.uri, { serverSelectionTimeoutMS: 15000 });
        await client.connect();
        database = client.db(config.mongo.dbName);
        mongo = true;

        const docs = await database.collection('kv').find({}).toArray();
        for (const d of docs) {
          try {
            cache.set(d._id, JSON.parse(d.json));
          } catch {}
        }
        console.log(`🍃 MongoDB conectado (${config.mongo.dbName}). Colecciones cargadas: ${docs.length}`);
      } catch (err) {
        // Si hay MONGO_URI pero falla, NO se cae a archivos:
        // se crearía una sesión nueva y se mezclarían los datos.
        try {
          if (client) await client.close();
        } catch {}
        client = null;
        database = null;
        mongo = false;
        initPromise = null;
        throw new Error(`No se pudo conectar a MongoDB: ${err.message}`);
      }
    } else {
      // ---------- Modo archivos (sin MONGO_URI) ----------
      console.log('⚠️ MONGO_URI no está definida: uso archivos locales (se pierden en cada deploy de Render).');
      try {
        if (fs.existsSync(DATA_DIR)) {
          for (const f of fs.readdirSync(DATA_DIR).filter((x) => x.endsWith('.json'))) {
            try {
              cache.set(f.replace(/\.json$/, ''), JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')));
            } catch {}
          }
        }
      } catch {}
    }

    // Guardar pendientes antes de que Render apague el proceso en cada deploy
    if (!hooksSet) {
      hooksSet = true;
      const shutdown = async (sig) => {
        console.log(`📴 ${sig}: guardando datos...`);
        try {
          await flushAll();
          if (client) await client.close();
        } catch {}
        process.exit(0);
      };
      process.on('SIGTERM', () => shutdown('SIGTERM'));
      process.on('SIGINT', () => shutdown('SIGINT'));
    }
  })();

  return initPromise;
}

function usingMongo() {
  return mongo;
}

function authCollection() {
  if (!mongo) throw new Error('MongoDB no está activo.');
  return database.collection('auth');
// Colección de MongoDB por nombre (la usan los sub-bots, una por número)
function collection(name) {
  if (!mongo) throw new Error('MongoDB no está activo.');
  return database.collection(name);
}
}

// Devuelve el valor guardado (el mismo objeto de la memoria). Si lo modificas, llama a save(nombre).
function get(name, def) {
  if (!cache.has(name)) cache.set(name, clone(def));
  return cache.get(name);
}

function set(name, value) {
  cache.set(name, value);
  save(name);
}

// Guarda con una pequeña espera para juntar cambios seguidos
function save(name) {
  if (!cache.has(name)) return;
  if (timers.has(name)) clearTimeout(timers.get(name));
  timers.set(
    name,
    setTimeout(() => {
      timers.delete(name);
      flush(name).catch((err) => console.error(`Error guardando "${name}":`, err.message));
    }, 250)
  );
}

async function flush(name) {
  if (!cache.has(name)) return;
  const value = cache.get(name);

  if (mongo) {
    // Se guarda como texto JSON para evitar problemas con claves que tienen puntos (ej. IDs de grupo)
    await database
      .collection('kv')
      .replaceOne({ _id: name }, { _id: name, json: JSON.stringify(value), updatedAt: new Date() }, { upsert: true });
  } else {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(path.join(DATA_DIR, `${name}.json`), JSON.stringify(value, null, 2));
  }
}

async function flushAll() {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  for (const name of cache.keys()) {
    try {
      await flush(name);
    } catch (err) {
      console.error(`Error guardando "${name}":`, err.message);
    }
  }
}
module.exports = { init, usingMongo, authCollection, collection, get, set, save, flush, flushAll };
