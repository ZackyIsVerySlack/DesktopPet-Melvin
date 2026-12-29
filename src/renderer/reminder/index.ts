import spec from '../../../pet-spec.json';
import type { PetSpec, Reminder } from '../../shared/contracts';
import './index.css';

const petSpec = spec as PetSpec;

// 设置主题色
const theme = petSpec.experience.theme;
document.documentElement.style.setProperty('--primary', theme.primary);
document.documentElement.style.setProperty('--accent', theme.accent);
document.documentElement.style.setProperty('--background', theme.background);
document.documentElement.style.setProperty('--surface', theme.surface);
document.documentElement.style.setProperty('--text', theme.text);
document.documentElement.style.setProperty('--muted', theme.muted);
document.documentElement.style.setProperty('--radius', `${theme.cornerRadius}px`);

const textInput = document.getElementById('reminder-text') as HTMLInputElement;
const timeInput = document.getElementById('reminder-time') as HTMLInputElement;
const saveBtn = document.getElementById('save-btn') as HTMLButtonElement;
const composeCard = document.getElementById('compose-card') as HTMLElement;
const dueCard = document.getElementById('due-card') as HTMLElement;
const dueText = document.getElementById('due-text') as HTMLElement;
const dueTime = document.getElementById('due-time') as HTMLElement;
const dueOk = document.getElementById('due-ok') as HTMLButtonElement;
const cancelBtn = document.getElementById('cancel-btn') as HTMLButtonElement;

// 设置默认时间为1小时后
function setDefaultTime(): void {
  const now = new Date();
  now.setHours(now.getHours() + 1);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  timeInput.value = `${year}-${month}-${day}T${hours}:${minutes}`;
}

setDefaultTime();

// 保存提醒
saveBtn.addEventListener('click', async () => {
  const text = textInput.value.trim();
  const time = timeInput.value;

  if (!text || !time) {
    return;
  }

  try {
    await window.petAPI?.reminders.save({
      text,
      dueAt: new Date(time).toISOString(),
    });
    textInput.value = '';
    setDefaultTime();
    composeCard.hidden = false;
    dueCard.hidden = true;
    await window.petAPI?.window.hideReminder();
  } catch (error) {
    console.error('Failed to save reminder:', error);
  }
});

// 取消
cancelBtn.addEventListener('click', async () => {
  textInput.value = '';
  setDefaultTime();
  composeCard.hidden = false;
  dueCard.hidden = true;
  await window.petAPI?.window.hideReminder();
});

// 监听提醒触发：只读展示，不往「添加」表单里写任何东西。
window.petAPI?.events.onReminder((reminder: Reminder) => {
  dueText.textContent = reminder.text;
  dueTime.textContent = new Date(reminder.dueAt).toLocaleString();
  composeCard.hidden = true;
  dueCard.hidden = false;
});

dueOk.addEventListener('click', () => {
  dueCard.hidden = true;
  composeCard.hidden = false;
  void window.petAPI?.window.hideReminder();
});

// 监听打开提醒编辑器
window.petAPI?.events.onReminderCompose(() => {
  dueCard.hidden = true;
  composeCard.hidden = false;
  textInput.value = '';
  setDefaultTime();
  textInput.focus();
});


