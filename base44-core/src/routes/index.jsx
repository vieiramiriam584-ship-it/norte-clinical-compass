import { createFileRoute } from "@tanstack/react-router";
import NorteCore from "@/components/NorteCore";
export const Route=createFileRoute("/")({ssr:false,head:()=>({meta:[{title:"Norte Clinical Core | PharmaCore Lite"}]}),component:NorteCore});