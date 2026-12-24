export type MotionLevel = 'full' | 'calm' | 'off';

/**
 * How much moves on the site. motion.css reads the level from <html data-motion>. Until somebody chooses, a device that
 * asks for less motion gets Off and every other gets Full.
 */
class Motion {
  public readonly changed = 'courseflow:motion';

  /**
   * Runs in the head of every page, before the first paint, so nothing is drawn still and then starts moving. The content
   * policy allows it by its hash.
   */
  public readonly bootScript = `(function(){
var d=document.documentElement,m=matchMedia('(prefers-reduced-motion: reduce)');
function show(){var c;try{c=localStorage.getItem('courseflow_motion')}catch(e){}
var n=c==='full'||c==='calm'||c==='off'?c:m.matches?'off':'full';
if(d.dataset.motion!==n){d.dataset.motion=n;dispatchEvent(new Event('${this.changed}'))}}
show();m.addEventListener('change',show);
document.addEventListener('visibilitychange',function(){d.toggleAttribute('data-away',document.visibilityState==='hidden')})
})()`;

  public level(): MotionLevel {
    const level = document.documentElement.dataset['motion'];
    return level === 'full' || level === 'calm' ? level : 'off';
  }
}

export const motion = new Motion();
