// Job Pipeline dedicado a una rama/revisión confiable, no a pull requests.
// El agente Linux ejecuta Docker en el servidor de destino y dispone de Node 24.
pipeline {
    agent { label 'inventory-production' }

    options {
        disableConcurrentBuilds()
        timestamps()
    }

    environment {
        COMPOSE_PROJECT_NAME = 'inventory-production'
        ENV_FILE = credentials('inventory-production-env')
    }

    stages {
        stage('Validar configuración') {
            steps {
                sh 'node tools/production.mjs config'
            }
        }

        stage('Construir imágenes') {
            steps {
                // Una imagen a la vez, aprovechando la caché de Docker.
                sh 'node tools/production.mjs build'
            }
        }

        stage('Levantar servicios') {
            steps {
                sh 'node tools/production.mjs up --no-build'
            }
        }
    }

    post {
        success { echo 'Despliegue finalizado; servicios saludables.' }
        failure { echo 'El despliegue falló. Revisa la etapa y el estado de los servicios.' }
    }
}
