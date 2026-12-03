const { proto, initAuthCreds, BufferJSON } = require('@whiskeysockets/baileys');

// Equivalente a useMultiFileAuthState, pero guardando en una colección de MongoDB
async function useMongoAuthState(collection) {
  const write = (data, id) =>
    collection.replaceOne(
      { _id: id },
      { _id: id, value: JSON.stringify(data, BufferJSON.replacer) },
      { upsert: true }
    );

  const read = async (id) => {
    const doc = await collection.findOne({ _id: id });
    return doc ? JSON.parse(doc.value, BufferJSON.reviver) : null;
  };

  const creds = (await read('creds')) || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {};
          if (!ids.length) return data;

          const docs = await collection.find({ _id: { $in: ids.map((id) => `${type}-${id}`) } }).toArray();
          const found = new Map(docs.map((d) => [d._id, d.value]));

          for (const id of ids) {
            const raw = found.get(`${type}-${id}`);
            let value = raw ? JSON.parse(raw, BufferJSON.reviver) : null;
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            data[id] = value;
          }
          return data;
        },

        set: async (data) => {
          const ops = [];
          for (const category of Object.keys(data)) {
            for (const id of Object.keys(data[category])) {
              const value = data[category][id];
              const key = `${category}-${id}`;
              if (value) {
                ops.push({
                  replaceOne: {
                    filter: { _id: key },
                    replacement: { _id: key, value: JSON.stringify(value, BufferJSON.replacer) },
                    upsert: true,
                  },
                });
              } else {
                ops.push({ deleteOne: { filter: { _id: key } } });
              }
            }
          }
          if (ops.length) await collection.bulkWrite(ops, { ordered: false });
        },
      },
    },
    saveCreds: () => write(creds, 'creds'),
  };
}

module.exports = { useMongoAuthState };
