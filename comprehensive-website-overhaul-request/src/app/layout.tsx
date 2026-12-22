import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title:'PoienSane · 工具箱', description:'云盘、物理题库、国际象棋、OCR、词汇与 Markdown 创作工具。',
};
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="zh-CN"><body>{children}</body></html>
}
