import React, { useEffect, useRef } from "react";
import { useAppDispatch, useAppSelector } from "../state/hooks";
import { extractSelection } from "./docxSlice";
import { parseHtml } from "../utils/utils";

export default function DocxWindow() {
  const ref = useRef<HTMLIFrameElement>(null);
	const data = useAppSelector(state => state.docx.data);
	const dispatch = useAppDispatch();

  useEffect(() => {
    if (!data || !ref.current) return;
		const el = parseHtml(data.content).documentElement;
    const body = el.getElementsByTagName('body').item(0);
    if (!body) return;
	  body.setAttribute('contentEditable', 'true');
	  ref.current.srcdoc = el.innerHTML;
  }, [data]);

  async function save() {
  }

  async function extract() {
    if (!ref.current?.contentDocument) return;
		await dispatch(extractSelection(ref.current.contentDocument));
  }
  
  return (
    <div className="h-full">
      <div>
        <button
          onClick={save}
        >
          <span>Save</span>
        </button>
        <button
          onClick={extract}
        >
          <span>Extract</span>
        </button>
      </div>
      <iframe
        ref={ref}
        className="w-full h-full"
      >
      </iframe>
    </div>
  );
}
