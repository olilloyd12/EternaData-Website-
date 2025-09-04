// Service Worker for EternaData
// Version 1.0.0

const CACHE_NAME = 'eternadata-v1.0.0';
const OFFLINE_PAGE = '/offline.html';

// Resources to cache immediately
const STATIC_RESOURCES = [
  '/',
  '/index.html',
  '/assets/styles.css',
  '/assets/script.js',
  '/assets/logo.svg',
  '/assets/favicon.svg',
  '/offline.html',
  'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap'
];

// Resources to cache on first visit
const RUNTIME_CACHE = [
  '/assets/',
  '/api/'
];

// Install event - cache static resources
self.addEventListener('install', (event) => {
  console.log('ServiceWorker installing...');
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Caching static resources');
        return cache.addAll(STATIC_RESOURCES);
      })
      .catch((error) => {
        console.error('Failed to cache static resources:', error);
      })
  );
  
  // Skip waiting to activate immediately
  self.skipWaiting();
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  console.log('ServiceWorker activating...');
  
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== CACHE_NAME) {
              console.log('Deleting old cache:', cacheName);
              return caches.delete(cacheName);
            }
          })
        );
      })
      .then(() => {
        // Claim all clients immediately
        return self.clients.claim();
      })
  );
});

// Fetch event - implement caching strategy
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  
  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }
  
  // Skip external resources (except fonts)
  if (url.origin !== location.origin && !url.hostname.includes('googleapis.com')) {
    return;
  }

  // Handle different types of requests
  if (request.destination === 'document') {
    event.respondWith(handleDocumentRequest(request));
  } else if (request.destination === 'image') {
    event.respondWith(handleImageRequest(request));
  } else if (isStaticAsset(request)) {
    event.respondWith(handleStaticAssetRequest(request));
  } else if (isAPIRequest(request)) {
    event.respondWith(handleAPIRequest(request));
  } else {
    event.respondWith(handleGenericRequest(request));
  }
});

// Handle document requests (HTML pages)
async function handleDocumentRequest(request) {
  try {
    // Try network first
    const networkResponse = await fetch(request);
    
    // Cache successful responses
    if (networkResponse.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
  } catch (error) {
    // Network failed, try cache
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    // No cache, return offline page
    return caches.match(OFFLINE_PAGE);
  }
}

// Handle image requests with cache-first strategy
async function handleImageRequest(request) {
  const cache = await caches.open(CACHE_NAME);
  
  try {
    // Check cache first
    const cachedResponse = await cache.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    // Not in cache, fetch from network
    const networkResponse = await fetch(request);
    
    // Cache successful responses
    if (networkResponse.ok) {
      cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
  } catch (error) {
    // Return fallback image if available
    return cache.match('/assets/fallback-image.svg') || 
           new Response('', { status: 404 });
  }
}

// Handle static assets (CSS, JS, fonts)
async function handleStaticAssetRequest(request) {
  const cache = await caches.open(CACHE_NAME);
  
  try {
    // Check cache first
    const cachedResponse = await cache.match(request);
    if (cachedResponse) {
      // Check if resource is stale (older than 1 hour)
      const cacheDate = cachedResponse.headers.get('date');
      if (cacheDate && Date.now() - new Date(cacheDate).getTime() < 3600000) {
        return cachedResponse;
      }
    }
    
    // Fetch fresh version
    const networkResponse = await fetch(request);
    
    // Cache successful responses
    if (networkResponse.ok) {
      cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
  } catch (error) {
    // Return cached version if network fails
    const cachedResponse = await cache.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    return new Response('', { status: 404 });
  }
}

// Handle API requests
async function handleAPIRequest(request) {
  try {
    // Always try network first for API requests
    const networkResponse = await fetch(request);
    
    // Cache GET requests only
    if (request.method === 'GET' && networkResponse.ok) {
      const cache = await caches.open(CACHE_NAME);
      // Cache for short time (5 minutes)
      const responseToCache = networkResponse.clone();
      responseToCache.headers.set('sw-cached', Date.now());
      cache.put(request, responseToCache);
    }
    
    return networkResponse;
  } catch (error) {
    // For GET requests, try cache as fallback
    if (request.method === 'GET') {
      const cachedResponse = await caches.match(request);
      if (cachedResponse) {
        // Check if cached response is not too old (5 minutes)
        const cachedTime = cachedResponse.headers.get('sw-cached');
        if (cachedTime && Date.now() - parseInt(cachedTime) < 300000) {
          return cachedResponse;
        }
      }
    }
    
    // Return error response
    return new Response(JSON.stringify({
      error: 'Network unavailable',
      cached: false
    }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// Handle other requests
async function handleGenericRequest(request) {
  try {
    const networkResponse = await fetch(request);
    return networkResponse;
  } catch (error) {
    const cachedResponse = await caches.match(request);
    return cachedResponse || new Response('', { status: 404 });
  }
}

// Helper functions
function isStaticAsset(request) {
  const url = new URL(request.url);
  return url.pathname.startsWith('/assets/') || 
         url.pathname.endsWith('.css') ||
         url.pathname.endsWith('.js') ||
         url.pathname.endsWith('.svg') ||
         url.pathname.endsWith('.png') ||
         url.pathname.endsWith('.jpg') ||
         url.pathname.endsWith('.webp') ||
         url.hostname.includes('googleapis.com') ||
         url.hostname.includes('gstatic.com');
}

function isAPIRequest(request) {
  const url = new URL(request.url);
  return url.pathname.startsWith('/api/');
}

// Background sync for form submissions
self.addEventListener('sync', (event) => {
  console.log('Background sync triggered:', event.tag);
  
  if (event.tag === 'contact-form-sync') {
    event.waitUntil(syncContactForms());
  }
});

// Sync contact forms when back online
async function syncContactForms() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const pendingForms = await cache.match('/pending-forms');
    
    if (pendingForms) {
      const forms = await pendingForms.json();
      
      for (const form of forms) {
        try {
          await fetch('/api/contact', {
            method: 'POST',
            headers: form.headers,
            body: form.body
          });
          
          console.log('Form synced successfully');
        } catch (error) {
          console.error('Failed to sync form:', error);
        }
      }
      
      // Clear pending forms after sync
      cache.delete('/pending-forms');
    }
  } catch (error) {
    console.error('Background sync failed:', error);
  }
}

// Push notification handling
self.addEventListener('push', (event) => {
  console.log('Push notification received');
  
  let notificationData = {};
  
  if (event.data) {
    try {
      notificationData = event.data.json();
    } catch (error) {
      notificationData = { title: 'EternaData', body: event.data.text() };
    }
  }
  
  const options = {
    title: notificationData.title || 'EternaData',
    body: notificationData.body || 'You have a new update',
    icon: '/assets/favicon.svg',
    badge: '/assets/badge.png',
    tag: 'eternadata-notification',
    data: notificationData.data || {},
    actions: [
      {
        action: 'view',
        title: 'View',
        icon: '/assets/view-icon.png'
      },
      {
        action: 'dismiss',
        title: 'Dismiss',
        icon: '/assets/dismiss-icon.png'
      }
    ]
  };
  
  event.waitUntil(
    self.registration.showNotification(options.title, options)
  );
});

// Handle notification clicks
self.addEventListener('notificationclick', (event) => {
  console.log('Notification clicked:', event.action);
  
  event.notification.close();
  
  if (event.action === 'view') {
    event.waitUntil(
      clients.openWindow('/') // Navigate to main page
    );
  }
});

// Handle notification close
self.addEventListener('notificationclose', (event) => {
  console.log('Notification closed');
});

// Message handling for communication with main thread
self.addEventListener('message', (event) => {
  console.log('ServiceWorker received message:', event.data);
  
  if (event.data && event.data.type) {
    switch (event.data.type) {
      case 'SKIP_WAITING':
        self.skipWaiting();
        break;
      
      case 'GET_VERSION':
        event.ports[0].postMessage({ version: CACHE_NAME });
        break;
      
      case 'CACHE_URLS':
        cacheUrls(event.data.urls);
        break;
      
      case 'CLEAR_CACHE':
        clearCache();
        break;
        
      default:
        console.log('Unknown message type:', event.data.type);
    }
  }
});

// Cache specific URLs on demand
async function cacheUrls(urls) {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(urls);
    console.log('URLs cached successfully:', urls);
  } catch (error) {
    console.error('Failed to cache URLs:', error);
  }
}

// Clear all caches
async function clearCache() {
  try {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames.map(cacheName => caches.delete(cacheName))
    );
    console.log('All caches cleared');
  } catch (error) {
    console.error('Failed to clear caches:', error);
  }
}

// Periodic cleanup of old cache entries
async function cleanupCache() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const requests = await cache.keys();
    
    const now = Date.now();
    const maxAge = 7 * 24 * 60 * 60 * 1000; // 7 days
    
    for (const request of requests) {
      const response = await cache.match(request);
      const dateHeader = response.headers.get('date');
      
      if (dateHeader) {
        const cacheDate = new Date(dateHeader).getTime();
        if (now - cacheDate > maxAge) {
          console.log('Removing old cache entry:', request.url);
          cache.delete(request);
        }
      }
    }
  } catch (error) {
    console.error('Cache cleanup failed:', error);
  }
}

// Run cleanup periodically
setInterval(cleanupCache, 24 * 60 * 60 * 1000); // Daily cleanup

console.log('ServiceWorker loaded successfully');