// Franchise Worker: separate deployment + same-origin bridge to Admin Worker API.
// This Worker contains NO database credentials or business rules.
// Cloudflare Service Binding invokes the Admin Worker privately.
const noStore={'cache-control':'no-store','content-type':'application/json; charset=utf-8'};
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    // Admin/bootstrap routes are never exposed via the Franchise website.
    if(/^\/api\/(?:admin|bootstrap|marketing)(?:\/|$)/.test(url.pathname))
      return new Response(JSON.stringify({error:'Not found'}),{status:404,headers:noStore});
    if(!env.BACKEND) return new Response(JSON.stringify({error:'Backend service binding missing'}),{status:503,headers:noStore});
    // Forward original Request, including Cookie / Origin, unchanged.
    // The browser always talks to its OWN website /api, so no CORS or 3rd-party cookies.
    return env.BACKEND.fetch(request);
  }
};
