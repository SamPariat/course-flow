import { useState } from 'react'
import { CalendarPlus } from 'lucide-react'
import { useAppData } from '../../store/store'
import { setPrefs } from '../../store/actions'
import { reminderIcs, type Reminder } from '../../lib/reminder'
import { saveTextFile } from '../../lib/platform'
import { Button } from '../ui/Button'
import { Segmented } from '../ui/Primitives'
import { useToast } from '../ui/Toast'

type Permission = NotificationPermission | 'unsupported'
const permission = (): Permission => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)

export function ReminderSettings() {
  const reminder: Reminder = useAppData().prefs.reminder ?? { on: false, time: '18:00' }
  const [allowed, setAllowed] = useState(permission)
  const toast = useToast()

  const ask = () => {
    if (permission() !== 'default') return setAllowed(permission())
    Notification.requestPermission().then(setAllowed, () => setAllowed(permission()))
  }
  const turn = (on: boolean) => {
    setPrefs({ reminder: { ...reminder, on } })
    if (on) ask()
  }
  const download = async () => {
    const r = await saveTextFile('courseflow-study-reminder.ics', reminderIcs(reminder.time || '18:00', new Date()), 'text/calendar')
    if (r === 'saved') toast('Calendar file downloaded. Open it to add the daily event.')
    else if (r === 'unavailable') toast('This browser could not save the file.', 'error')
  }

  return (
    <>
      <div className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-[13.5px] font-medium text-zinc-100">Daily study reminder</div>
          <div className="text-[13px] text-zinc-500 dark:text-zinc-400">Once a day, while CourseFlow is open on this device.</div>
        </div>
        <Segmented
          label="Daily study reminder"
          value={reminder.on ? 'on' : 'off'}
          onChange={(v) => turn(v === 'on')}
          options={[{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]}
        />
      </div>
      {reminder.on && (
        <div className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <label htmlFor="reminder-time" className="text-[13.5px] font-medium text-zinc-100">Reminder time</label>
            <div className="text-[13px] text-zinc-500 dark:text-zinc-400" role="status">
              {allowed === 'granted' && 'Shown as a notification and inside the app.'}
              {allowed === 'denied' && 'Notifications are blocked for this site, so the reminder only shows inside the app.'}
              {allowed === 'unsupported' && 'This browser has no notifications, so the reminder only shows inside the app.'}
              {allowed === 'default' && 'Allow notifications to be told when you are on another tab.'}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {allowed === 'default' && <Button size="sm" onClick={ask}>Allow notifications</Button>}
            <input
              id="reminder-time"
              type="time"
              className="field h-8 w-32 text-[13px]"
              value={reminder.time}
              onChange={(e) => setPrefs({ reminder: { ...reminder, time: e.target.value } })}
            />
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-[13.5px] font-medium text-zinc-100">When CourseFlow is closed</div>
          <div className="text-[13px] text-zinc-500 dark:text-zinc-400">
            Add a daily event at {reminder.time || '18:00'} to your phone or computer calendar.
          </div>
        </div>
        <Button className="shrink-0" size="sm" icon={<CalendarPlus size={15} />} onClick={() => void download()}>
          Add to my calendar
        </Button>
      </div>
    </>
  )
}
