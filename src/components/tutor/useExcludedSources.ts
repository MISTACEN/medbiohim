import {useCallback,useRef,useState} from "react";

/**
 * Исключение источников из контекста тьютора (OS-AI-ORCHESTRATION, инкремент 2):
 * id фрагментов и общий запрет материалов сайта. Исключённое не уходит в модель.
 * Вынесено из useTutorChat, чтобы контроллер не рос (лимит 300/431 строк).
 */
export function useExcludedSources(fragments:{id:string}[]|null){
  const [excludedFragmentIds,setExcludedFragmentIds]=useState<string[]>([]);
  const [excludeAllSources,setExcludeAllSources]=useState(false);
  const fragmentsRef=useRef(fragments);
  fragmentsRef.current=fragments;

  /** Исключить/вернуть один фрагмент «Найденных фрагментов». */
  function toggleFragment(id:string){
    const key=String(id);
    // Общий запрет снимаем, вернув один источник: остальные остаются
    // исключёнными поштучно — так кнопка «Вернуть» у фрагмента честная.
    if(excludeAllSources){
      const others=(fragmentsRef.current||[]).map(f=>f.id).filter(x=>x!==key);
      setExcludeAllSources(false);
      setExcludedFragmentIds(others);
      return;
    }
    setExcludedFragmentIds(ids=>ids.includes(key)?ids.filter(x=>x!==key):[...ids,key]);
  }

  /** «Не отправлять материалы сайта»: исключить весь блок целиком. */
  function excludeAll(){ setExcludeAllSources(true); }

  /** Вернуть все источники в контекст. */
  function includeAll(){ setExcludeAllSources(false); setExcludedFragmentIds([]); }

  /** Сброс при смене чата. */
  const resetExcluded=useCallback(()=>{ setExcludeAllSources(false); setExcludedFragmentIds([]); },[]);

  return {excludedFragmentIds, excludeAllSources, toggleFragment, excludeAll, includeAll, resetExcluded};
}
