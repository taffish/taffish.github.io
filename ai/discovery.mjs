import {commandNames,taskHints,titleAndNames} from '../portal/search.mjs';
import {size,splitItems,title} from './text.mjs';

// Each posting points to one App, regardless of how many releases match.
// Exact references, examples and constraints belong in the version guides.
const words=s=>String(s??'').normalize('NFKC').toLowerCase().match(/[a-z][a-z0-9]{2,}/g)??[];
const skip=new Set('the and with without for from into this that one more single each any using use when over per not only all'.split(' '));
const shard=key=>key.match(/^-*([a-z0-9])/i)?.[1]?.toLowerCase()??'zh';
export function discovery(apps){
  const topics=new Map(),entries=new Map(),options=new Map();
  for(const [app,group] of apps){
    const link='['+app+'](../'+app+'/index.json)';
    const post=(set,key)=>{
      if(typeof key!=='string'||!/^(?:-*[a-z0-9]|[\u3400-\u9fff])/i.test(key)||size(key)>256||key.includes(']('))return;
      if(!set.has(key))set.set(key,new Set());
      set.get(key).add(link);
    };
    for(const {v,commands} of group){
      for(const word of [...v.keywords??[],...v.categories??[]])post(topics,word.toLowerCase());
      post(entries,v.command);
      for(const {p,fields,uses} of commands){
        for(const name of commandNames(p).names)post(entries,name);
        for(const {i} of fields)for(const name of titleAndNames(i).names)post(options,name);
        for(const {s} of uses){
          const hints=taskHints(p,s);
          for(const term of hints.terms)post(topics,term);
          // A compound hit requires both hints within the SAME use. Do not
          // combine a format in one version with a task in another one.
          for(const format of hints.formats)for(const action of hints.actions)post(topics,format+' '+action);
          post(entries,s.key);
          for(const word of words(s.label))if(!skip.has(word))post(entries,word);
        }
      }
    }
  }
  return {topics:pages(topics),entries:pages(entries),options:pages(options)};
}

function pages(postings){
  const byLetter=new Map();
  const order=new Intl.Collator('en');
  for(const [key,links] of [...postings].sort(([a],[b])=>order.compare(a,b))){
    const initial=shard(key);
    if(!byLetter.has(initial))byLetter.set(initial,[]);
    // Even a single ubiquitous flag can outgrow one page. Repeat its label
    // on each continuation instead of splitting a Markdown link.
    for(const chunk of splitItems([...links],10800))
      byLetter.get(initial).push('- '+title(key)+': '+chunk.join(' '));
  }
  return byLetter;
}
