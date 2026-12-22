import Config from './config.js'

export default class View {

    static #cache = new Map()

    static #getViewContent(view){

        if(!this.#cache.has(view)){

            this.#cache.set(view, this.#fetchViewContent(view))

        }

        return this.#cache.get(view)

    }

    static async #fetchViewContent(view){

        try {

            let file = null
    
            if(view){
    
                const dir = `${Config.urlBase}/assets/view/`

                // Só tenta o "<view>.html" se não houver "<view>/index.html"
                let result = await fetch(dir + view + '/index.html')

                if(!result.ok) result = await fetch(dir + view + '.html')
                if(!result.ok) throw new Error

                file = result.text()
                
            }
                    
            return file

        } catch(e) {

            return ""

        }

    }

    static async render(view, vars = {}){

        let viewContent = await this.#getViewContent(view);

        if(typeof viewContent != "string" || !viewContent){

            return null;

        }

        let varsKeys = Object.keys(vars),
            newVarsKeys = varsKeys.map((key) => {

                return `{{${key}}}`

            })

        newVarsKeys.forEach(async (key, index) => {

            const value = (vars[varsKeys[index]] != null ? vars[varsKeys[index]] : '')
            
            viewContent = viewContent.replaceAll(key, () => value)

        })
        
        return viewContent

    }

}