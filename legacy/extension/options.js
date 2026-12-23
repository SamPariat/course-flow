const $ = (id) => document.getElementById(id)
let settings

function draw() {
  $('on').checked = settings.on
  const asking = settings.asking && !settings.sites.includes(settings.asking) ? settings.asking : null
  $('asking').hidden = !asking
  $('asking-site').textContent = asking ?? ''
  $('sites').replaceChildren(...settings.sites.map((site) => {
    const li = document.createElement('li')
    const remove = document.createElement('button')
    remove.type = 'button'
    remove.textContent = 'Remove'
    remove.setAttribute('aria-label', `Remove ${site}`)
    remove.onclick = () => save({ sites: settings.sites.filter((s) => s !== site) }, `${site} removed`)
    li.append(site, remove)
    return li
  }))
}

async function save(change, message) {
  settings = { ...settings, ...change }
  // The list is saved with what this download brought, so an address you remove does not come back.
  await chrome.storage.local.set(change.sites ? { ...change, known: settings.known } : change)
  $('msg').textContent = message
  draw()
}

const add = (site) => save({ sites: [...new Set([...settings.sites, site])], asking: null }, `${site} added. Go back to CourseFlow: it works there now.`)

$('on').onchange = (e) => save({ on: e.target.checked }, e.target.checked ? 'On' : 'Off. YouTube plays at its own speeds.')
$('allow').onclick = () => add(settings.asking)
$('ignore').onclick = () => save({ asking: null }, 'Not allowed')
$('add').onsubmit = (e) => {
  e.preventDefault()
  const site = siteAddress($('site').value)
  if (!site) return void ($('msg').textContent = 'That is not a site address. Example: your-site.vercel.app')
  if (settings.sites.includes(site)) return void ($('msg').textContent = `${site} is already there`)
  $('site').value = ''
  void add(site)
}
readSettings().then((s) => { settings = s; draw(); $('version').textContent = `Version ${chrome.runtime.getManifest().version}` })
