// No page access, session handling, network requests or periodic checks.
chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('dashboard.html');
  const existing = (await chrome.tabs.query({})).find(tab => tab.url === url);
  if (!existing) return chrome.tabs.create({url});
  await chrome.windows.update(existing.windowId, {focused: true});
  await chrome.tabs.update(existing.id, {active: true});
});

// Paint the toolbar mark from the same palette as the dashboard.
function paintIcon() {
  const images={};
  for(const size of [16,32,48,128]){
    const canvas=new OffscreenCanvas(size,size);
    const ctx=canvas.getContext('2d');
    ctx.scale(size/32,size/32);
    ctx.fillStyle='#006e63';
    ctx.beginPath();
    ctx.roundRect(0,0,32,32,7);
    ctx.fill();
    ctx.strokeStyle='#fff';
    ctx.lineWidth=3;
    ctx.lineCap='round';
    ctx.lineJoin='round';
    ctx.beginPath();
    ctx.moveTo(6,17);ctx.lineTo(12,17);ctx.lineTo(15,8);
    ctx.lineTo(19,24);ctx.lineTo(22,15);ctx.lineTo(26,15);
    ctx.stroke();
    images[size]=ctx.getImageData(0,0,size,size);
  }
  chrome.action.setIcon({imageData:images});
}
chrome.runtime.onInstalled.addListener(paintIcon);
chrome.runtime.onStartup.addListener(paintIcon);
