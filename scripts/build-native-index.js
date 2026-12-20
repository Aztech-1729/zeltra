import {writeNativeIndex} from '../packages/components/native-assets.js';
const index=writeNativeIndex(undefined,undefined,{log:s=>console.log(s)});
console.log('Native catalog: '+index.total+' safe components across '+Object.keys(index.collections).length+' collections; '+index.skipped+' unsupported; restricted '+index.excluded.join(', '));
