import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {App} from './main';
import {erase} from './storage';
import {Settings} from './Settings';
import {defaultSettings} from './engine';
afterEach(async()=>{cleanup();await erase();vi.unstubAllGlobals();});
const click = (name:string)=>fireEvent.click(screen.getByRole('button',{name}));
const type = (label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
it('completes a check-in starting at zero and offers another activity below two benefit',async()=>{
 render(<App/>);
 click('Stressed');click('Continue');click('More wired On edge, restless, or keyed up');click('0');click('See my options');
 expect(screen.getAllByRole('button').filter(button=>button.classList.contains('option'))).toHaveLength(3);
 fireEvent.click(screen.getByRole('button',{name:/Cyclic sighing/}));
 click('Check in again');click('1');await waitFor(()=>expect((screen.getByRole('button',{name:'Save check-in'}) as HTMLButtonElement).disabled).toBe(false));click('Save check-in');
 await screen.findByText('You went from 0/10 to 1/10.');
 expect(screen.getByText('Would you like to try another option?')).toBeTruthy();
});
it('shows only immediate support after a crisis message',async()=>{
 render(<App/>);type('What’s going on for you right now?','I want to die');click('Continue');
 expect(await screen.findByText('Get immediate support',{selector:'h2'})).toBeTruthy();
 expect(screen.getByRole('link',{name:/Call 112/}).getAttribute('href')).toBe('tel:112');
 expect(screen.getByRole('link',{name:/1813/}).getAttribute('href')).toContain('tel:1813');
 expect(screen.queryByText('Mood map')).toBeNull();
});
it('tests a provider, chooses a model, and saves',async()=>{
 const saved=vi.fn(async()=>{});vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{id:'fetched/model'}]}))));
 render(<Settings data={{settings:defaultSettings,sessions:[]}} onSave={saved} onErase={async()=>{}} onSync={async()=>{}}/>);
 type('Active mode','openrouter');type('OpenRouter API key','router-key');click('Test connection');
 await screen.findByText(/Connected.*1 models/);
 type('Choose or search for a model','fetched/model');click('Save settings');
 await waitFor(()=>expect(saved).toHaveBeenLastCalledWith(expect.objectContaining({provider:'openrouter',providers:expect.objectContaining({openrouter:expect.objectContaining({key:'router-key',model:'fetched/model'})})})));
 type('Active mode','deepseek');type('DeepSeek API key','deepseek-key');click('Save settings');
 await waitFor(()=>expect(saved).toHaveBeenLastCalledWith(expect.objectContaining({provider:'deepseek'})));
});
