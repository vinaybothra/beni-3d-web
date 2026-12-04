// A plain notice for when a page cannot start: no WebGL 2, the 3D engine could not be fetched, or the
// browser is too old for import maps. A classic script, so it still runs where the page's modules cannot.
// The page scripts set window.__beniStarted once they draw, after which errors are left to the console.
(function(){
  let shown = false;
  function show(){
    if(shown || window.__beniStarted) return; shown = true;
    let gl = null; try{ gl = document.createElement('canvas').getContext('webgl2'); }catch(e){}
    const p = document.createElement('p'); p.setAttribute('role', 'alert');
    p.textContent = gl ? 'Beni 3D could not start. Check the internet connection, then reload the page.'
                       : 'Beni 3D needs WebGL 2, which this browser or device does not offer.';
    p.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:20;margin:0;' +
      'width:max-content;max-width:min(420px,calc(100vw - 32px));padding:16px 20px;border-radius:16px;' +
      'background:#fff;color:#121620;border:1px solid #cdd4de;box-shadow:0 14px 44px rgba(0,0,0,.3);' +
      'font:600 14px/1.45 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;text-align:center';
    (document.body || document.documentElement).appendChild(p);
  }
  // uncaught errors while starting, and a module script (or one it imports) that fails to load
  addEventListener('error', e => { if(e instanceof ErrorEvent || e.target?.tagName === 'SCRIPT') show(); }, true);
})();
