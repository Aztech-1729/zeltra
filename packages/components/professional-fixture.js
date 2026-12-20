// Editable acceptance fixture based on the user's reference composition.
export const assistantIntro={
  title:'ME, HERE TO HELP',subtitle:'A simple map of the assistant experience in Arena.ai Agent Mode',kicker:'A QUICK INTRODUCTION',
  footer:'In short: you direct the work; I help carry it out.',
  theme:'light',direction:'LR',
  nodes:[
    {id:'human',role:'human',eyebrow:'The human',title:'You',body:'Set the goal and context.\nSteer, question, and review.'},
    {id:'platform',role:'platform',eyebrow:'The platform',title:'Arena.ai Agent Mode',body:'The environment where this assistant runs.'},
    {id:'assistant',role:'assistant',eyebrow:'The assistant',title:'Me: a helpful AI agent',body:'I help with the task you bring to the conversation.'},
    {id:'tools',role:'tool',eyebrow:'When available / useful',title:'Tools',body:'Web, workspace, code, and other task tools.'},
    {id:'result',role:'deliverable',eyebrow:'What you get',title:'An answer or a useful deliverable',body:'You can ask for changes, add context, or redirect me.'},
    {id:'note',role:'note',eyebrow:'A note on models',title:'Models vary by session',body:'Different models may power different sessions. I cannot identify the model serving this one.'}
  ],
  edges:[{from:'human',to:'platform'},{from:'platform',to:'assistant'},{from:'assistant',to:'tools',label:'If useful',optional:true},{from:'assistant',to:'result'},{from:'tools',to:'result'},{from:'result',to:'human',label:'Review · refine · continue',role:'feedback',fromPort:'west',toPort:'south'}]
};
