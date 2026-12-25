import { useEffect, useState } from 'react';
import { useClient } from '../../context/client-context';

const NO_AUTHORIZATION = { authorization: null, origins: [] };

// One pending/settled lookup per collection, per client. A new client is created
// whenever the API key changes, so keying on it drops stale entries automatically.
let cache = new WeakMap();

export const clearImageAuthorizationCache = () => {
  cache = new WeakMap();
};

const normalizeOrigins = (origins) => {
  if (!Array.isArray(origins)) {
    return [];
  }
  return origins.reduce((acc, origin) => {
    if (typeof origin !== 'string') {
      return acc;
    }
    try {
      acc.push(new URL(origin).origin);
    } catch (_) {
      // ignore malformed entries
    }
    return acc;
  }, []);
};

const extractImageAuthorization = (collectionInfo) => {
  // The JS client strips the REST `result` wrapper, but accept both shapes.
  const metadata = collectionInfo?.config?.metadata ?? collectionInfo?.result?.config?.metadata;
  if (!metadata || typeof metadata !== 'object') {
    return NO_AUTHORIZATION;
  }
  const authorization = metadata.image_authorization;
  if (typeof authorization !== 'string' || authorization === '') {
    return NO_AUTHORIZATION;
  }
  return { authorization, origins: normalizeOrigins(metadata.image_authorization_origins) };
};

const loadImageAuthorization = (client, collectionName) => {
  let byCollection = cache.get(client);
  if (!byCollection) {
    byCollection = new Map();
    cache.set(client, byCollection);
  }
  if (!byCollection.has(collectionName)) {
    const promise = client
      .getCollection(collectionName)
      .then(extractImageAuthorization)
      .catch((err) => {
        console.warn(
          `Could not load collection info for "${collectionName}", loading images without authorization: ${err?.message}`
        );
        return NO_AUTHORIZATION;
      });
    byCollection.set(collectionName, promise);
  }
  return byCollection.get(collectionName);
};

// Payload URLs are user data: only hand the header to the dashboard's own host
// or to origins the collection metadata explicitly allows.
export const isAuthorizationAllowed = (url, origins) => {
  let parsed;
  try {
    parsed = new URL(url);
  } catch (_) {
    return false;
  }
  return parsed.hostname === window.location.hostname || origins.includes(parsed.origin);
};

// Resolve the Authorization header value to use for an image URL.
// Returns { pending, authorization }; `authorization` is null when no header should be sent.
export const useImageAuthorization = (collectionName, url) => {
  const { client } = useClient();
  const [resolved, setResolved] = useState({ client: null, collectionName: null, value: null });

  useEffect(() => {
    if (!collectionName) {
      return;
    }
    let active = true;
    loadImageAuthorization(client, collectionName).then((value) => {
      if (active) {
        setResolved({ client, collectionName, value });
      }
    });
    return () => {
      active = false;
    };
  }, [client, collectionName]);

  if (!collectionName) {
    return { pending: false, authorization: null };
  }
  if (resolved.client !== client || resolved.collectionName !== collectionName) {
    return { pending: true, authorization: null };
  }
  const { authorization, origins } = resolved.value;
  if (!authorization || !isAuthorizationAllowed(url, origins)) {
    return { pending: false, authorization: null };
  }
  return { pending: false, authorization };
};

// Turn an image URL into something an <img> can display.
// Without an authorization value the URL is returned untouched; with one the image is
// fetched with the header and exposed as an object URL. Returns { src, failed }, where
// `src` is null while authorization is pending, while loading, or on failure.
export const useImageSrc = (src, authorization, pending = false) => {
  const [state, setState] = useState({ key: null, objectUrl: null, failed: false });

  useEffect(() => {
    if (pending || !authorization) {
      return;
    }
    const controller = new AbortController();
    let objectUrl = null;

    fetch(src, { headers: { Authorization: authorization }, signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) {
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setState({ key: src, objectUrl, failed: false });
      })
      .catch((err) => {
        if (controller.signal.aborted) {
          return;
        }
        console.warn(`Failed to load image ${src}: ${err?.message || 'network error'}`);
        setState({ key: src, objectUrl: null, failed: true });
      });

    return () => {
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src, authorization, pending]);

  if (pending) {
    return { src: null, failed: false };
  }
  if (!authorization) {
    return { src, failed: false };
  }
  if (state.key !== src) {
    return { src: null, failed: false };
  }
  return { src: state.objectUrl, failed: state.failed };
};
