/**
 * @file
 * @copyright 2020 Aleksej Komarov
 * @license MIT
 */

let socket;
let reconnectTimer;
let reconnectOnClose = false;
let disconnected = false;
let unloading = false;
const queue = [];
const subscribers = [];

const ensureConnection = () => {
  if (process.env.NODE_ENV !== 'production') {
    if (unloading || !window.WebSocket) {
      return;
    }
    if (!socket && !reconnectTimer) {
      const DEV_SERVER_IP = process.env.DEV_SERVER_IP || '127.0.0.1';
      socket = new WebSocket(`ws://${DEV_SERVER_IP}:3000`);
      socket.onopen = () => {
        // Empty the message queue
        while (queue.length !== 0) {
          const msg = queue.shift();
          socket.send(msg);
        }
      };
      socket.onclose = () => {
        socket = undefined;
        disconnected = true;
        if (reconnectOnClose && !unloading) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = undefined;
            ensureConnection();
          }, 1000);
        }
      };
      socket.onmessage = event => {
        const msg = JSON.parse(event.data);
        for (let subscriber of subscribers) {
          subscriber(msg);
        }
      };
    }
  }
};

if (process.env.NODE_ENV !== 'production') {
  window.onunload = () => {
    unloading = true;
    clearTimeout(reconnectTimer);
    if (socket) {
      socket.close();
    }
  };
}

export const subscribe = fn => subscribers.push(fn);

/**
 * A json serializer which handles circular references and other junk.
 */
const serializeObject = obj => {
  let refs = [];
  const primitiveReviver = value => {
    if (typeof value === 'number' && !Number.isFinite(value)) {
      return {
        __number__: String(value),
      };
    }
    if (typeof value === 'undefined') {
      return {
        __undefined__: true,
      };
    }
    return value;
  };
  const objectReviver = (key, value) => {
    if (typeof value === 'object') {
      if (value === null) {
        return value;
      }
      // Circular reference
      if (refs.includes(value)) {
        return '[circular ref]';
      }
      refs.push(value);
      // Error object
      const isError = value instanceof Error || (
        value.code && value.message && value.message.includes('Error')
      );
      if (isError) {
        return {
          __error__: true,
          string: String(value),
          stack: value.stack,
        };
      }
      // Array
      if (Array.isArray(value)) {
        return value.map(primitiveReviver);
      }
      return value;
    }
    return primitiveReviver(value);
  };
  const json = JSON.stringify(obj, objectReviver);
  refs = null;
  return json;
};

export const sendMessage = msg => {
  if (process.env.NODE_ENV !== 'production') {
    const json = serializeObject(msg);
    // Send message using WebSocket
    if (window.WebSocket) {
      ensureConnection();
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(json);
      }
      else {
        // Keep only 100 latest messages in the queue
        if (queue.length > 100) {
          queue.shift();
        }
        queue.push(json);
      }
    }
    // Send message using plain HTTP request.
    else {
      const DEV_SERVER_IP = process.env.DEV_SERVER_IP || '127.0.0.1';
      const req = new XMLHttpRequest();
      req.open('POST', `http://${DEV_SERVER_IP}:3001`, true);
      req.timeout = 250;
      req.send(json);
    }
  }
};

export const sendLogEntry = (level, ns, ...args) => {
  if (process.env.NODE_ENV !== 'production') {
    try {
      sendMessage({
        type: 'log',
        payload: {
          level,
          ns: ns || 'client',
          args,
        },
      });
    }
    catch (err) {}
  }
};

export const setupHotReloading = () => {
  if (process.env.NODE_ENV !== 'production'
      && process.env.WEBPACK_HMR_ENABLED
      && window.WebSocket) {
    if (module.hot) {
      let pendingUpdate;
      let updating = false;

      const applyUpdates = async () => {
        updating = true;
        while (pendingUpdate) {
          const { hash, canReload } = pendingUpdate;
          pendingUpdate = undefined;
          try {
            while (__webpack_hash__ !== hash) {
              const previousHash = __webpack_hash__;
              const modules = await module.hot.check(true);
              sendLogEntry(0, null, 'outdated modules', modules);
              if (!modules || __webpack_hash__ === previousHash) {
                break;
              }
            }
          }
          catch (err) {
            sendLogEntry(0, null, 'reload error', err);
          }
          if (__webpack_hash__ !== hash && canReload) {
            window.location.reload();
            return;
          }
        }
        updating = false;
      };

      subscribe(({ type, hash, snapshot }) => {
        if (type === 'hotUpdate' && hash) {
          // A newly loaded page may still be served stale assets. Only a
          // live update or a reconnect can trigger a full page reload.
          pendingUpdate = { hash, canReload: !snapshot || disconnected };
          if (!updating) {
            applyUpdates();
          }
        }
      });
      reconnectOnClose = true;
      ensureConnection();
      sendLogEntry(0, null, 'setting up hot reloading');
    }
  }
};
