//! A rounded host-backdrop visual underneath WebView2. No screen capture, timers,
//! extra windows or whole-window Acrylic rectangle. COM objects stay on the UI thread.
use std::{cell::RefCell, collections::HashMap};
use tauri::WebviewWindow;
use windows::{core::Interface, System::{DispatcherQueue, DispatcherQueueController}, UI::Composition::{Compositor, CompositionRoundedRectangleGeometry, SpriteVisual, CompositionBorderMode, Desktop::DesktopWindowTarget}, Win32::{Graphics::Dwm::{DwmSetWindowAttribute,DWMWA_USE_HOSTBACKDROPBRUSH},System::WinRT::{CreateDispatcherQueueController,DispatcherQueueOptions,DQTYPE_THREAD_CURRENT,DQTAT_COM_STA,Composition::ICompositorDesktopInterop}}};
use windows_numerics::Vector2;
struct Backdrop { target:DesktopWindowTarget, visual:SpriteVisual, geometry:CompositionRoundedRectangleGeometry }
impl Drop for Backdrop {fn drop(&mut self){let _=self.target.Close();}}
thread_local! {
 static QUEUE:RefCell<Option<DispatcherQueueController>>=const{RefCell::new(None)};
 static BACKDROPS:RefCell<HashMap<String,Backdrop>>=RefCell::new(HashMap::new());
}
fn create(w:&WebviewWindow)->Result<Backdrop,Box<dyn std::error::Error>>{
 if DispatcherQueue::GetForCurrentThread().is_err(){
  let controller=unsafe{CreateDispatcherQueueController(DispatcherQueueOptions{dwSize:std::mem::size_of::<DispatcherQueueOptions>() as u32,threadType:DQTYPE_THREAD_CURRENT,apartmentType:DQTAT_COM_STA})?};
  QUEUE.with(|q|*q.borrow_mut()=Some(controller));
 }
 let hwnd=w.hwnd()?;
 unsafe {DwmSetWindowAttribute(hwnd,DWMWA_USE_HOSTBACKDROPBRUSH,&1i32 as *const _ as _,4)?;}
 let compositor=Compositor::new()?;
 let interop:ICompositorDesktopInterop=compositor.cast()?;
 let target=unsafe{interop.CreateDesktopWindowTarget(hwnd,false)?};
 let visual=compositor.CreateSpriteVisual()?;
 visual.SetBrush(&compositor.CreateHostBackdropBrush()?)?;
 visual.SetBorderMode(CompositionBorderMode::Soft)?;
 let geometry=compositor.CreateRoundedRectangleGeometry()?;
 visual.SetClip(&compositor.CreateGeometricClipWithGeometry(&geometry)?)?;
 target.SetRoot(&visual)?;
 let result=Backdrop{target,visual,geometry};
 size(w,&result)?;
 Ok(result)
}
fn size(w:&WebviewWindow,b:&Backdrop)->Result<(),Box<dyn std::error::Error>>{
 let size=w.inner_size()?;let scale=w.scale_factor()? as f32;
 let bounds=Vector2{X:size.width as f32,Y:size.height as f32};
 b.visual.SetSize(bounds)?;b.geometry.SetSize(bounds)?;
 b.geometry.SetCornerRadius(Vector2{X:22.*scale,Y:22.*scale})?;
 Ok(())
}
pub fn apply(w:&WebviewWindow,enabled:bool){
 let w=w.clone();let dispatch=w.clone();
 let _=dispatch.run_on_main_thread(move||BACKDROPS.with(|all|{
  let mut all=all.borrow_mut();
  if !enabled{all.remove(w.label());return}
  if !all.contains_key(w.label()){
   match create(&w){Ok(b)=>{all.insert(w.label().into(),b);},Err(e)=>eprintln!("Rounded backdrop unavailable: {e}")}
  }
 }));
}
pub fn resize(w:&WebviewWindow){BACKDROPS.with(|all|{if let Some(b)=all.borrow().get(w.label()){let _=size(w,b);}})}
pub fn remove(label:&str){BACKDROPS.with(|all|{all.borrow_mut().remove(label);})}
