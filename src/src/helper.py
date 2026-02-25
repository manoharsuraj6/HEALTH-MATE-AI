
import os
from dotenv import load_dotenv
from langchain_community.document_loaders import PyPDFLoader
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_community.document_loaders import DirectoryLoader
from langchain.schema import Document
from pypdf import PdfReader
from langchain.embeddings import HuggingFaceEmbeddings
from pinecone import Pinecone
from pinecone import ServerlessSpec
from langchain.chains import create_retrieval_chain
from langchain.chains.combine_documents import create_stuff_documents_chain
from langchain_core.prompts import ChatPromptTemplate
from pinecone import ServerlessSpec





# ------------------------1. Load your PDF file----------------------
pdf_path = r"C:\Users\ASUS\medical rag\medical-rag-chatbot\data\The-Gale-Encyclopedia-of-Medicine-3rd-Edition-staibabussalamsula.ac_.id_.pdf"
reader = PdfReader(pdf_path)

# ------------------------2. Extract text from each page----------------------
full_text = ""
for i, page in enumerate(reader.pages):
    text = page.extract_text()
    if text:
        full_text += text + "\n"
    print(f"✅ Extracted page {i+1}/{len(reader.pages)}")


# ------------------------3. Split text into chunks for RAG----------------------
text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=2000,     # each chunk ~1000 characters
    chunk_overlap=200,   # overlap between chunks for context
)

chunks = text_splitter.split_text(full_text)

# ------------------------4. Preview----------------------
print(f"\n✅ Total chunks created: {len(chunks)}")
print("\n--- Example Chunk (1) ---\n")
print(chunks[0][:500])  # show first 500 chars of first chunk

# ------------------------5. Create Documents----------------------
Documents = [Document(page_content=chunk, metadata={"source": "medical-pdf"}) for chunk in chunks]

# ------------------------6. Download model----------------------
def download_model():
    embeddings = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")
    return embeddings
download_model()
Embeddings = download_model()

#------------------------7. Load variables from .env file----------------------
load_dotenv()

#-----------------------8. Access Pinecone keys----------------------
pinecone_api_key = os.getenv("PINECONE_API_KEY")
pinecone_env = os.getenv("PINECONE_ENVIRONMENT")

#-----------------------9. Access Gemini key----------------------
gemini_api_key = os.getenv("GEMINI_API_KEY")

#-----------------------10. Initialize Pinecone----------------------
pinecone = Pinecone(api_key="pinecone_api_key")
index_name = "medical-rag-bot-index"

#-----------------------11. Create the index if it doesn't exist----------------------
if index_name not in (index_name):
    pc.create_index(
        name=index_name,
        dimension=384,  # Must match your embedding model output (MiniLM-L6-v2 = 384)
        metric="cosine",
        spec=ServerlessSpec(
            cloud="aws",      # Choose between "aws" or "gcp"
            region="us-east-1"  # Or another supported region (e.g., "us-west-2", "eu-west-1")
        )
    )
#-----------------------11. Create vector store-----------------------------------
from langchain_pinecone import PineconeVectorStore

vector_store = PineconeVectorStore.from_existing_index(
    embedding=Embeddings,
    index_name=index_name,
)
retiver = vector_store.as_retriever( search_type="similarity",search_kwargs={"k": 3})
#vector_store.as_retriever
retrived_vectorbase_answer = retiver.invoke("what is acne")


#-----------------------12. intilizing llm gemini-----------------------------------
my_api_key = os.getenv("GEMINI_API_KEY") 
llm = ChatGoogleGenerativeAI(model="gemini-2.5-flash", google_api_key=my_api_key)


#----------------------- 13. Create the document and retrieval chains----------------
system_prompt = (
    "You are an Medical assistant for question-answering tasks. "
    "Use the following pieces of retrieved context to answer "
    "the question. If you don't know the answer, say that you "
    "don't know. Use three sentences maximum and keep the "
    "answer concise."
    "\n\n"
    "{context}"
)

prompt = ChatPromptTemplate.from_messages(
    [
        ("system", system_prompt),
        ("human", "{input}"),
    ]
)

question_answer_chain = create_stuff_documents_chain(llm, prompt)
rag_chain = create_retrieval_chain(retiver, question_answer_chain)

#------------------------ 14. Invoke the RAG chain with a specific question-----------
response = rag_chain.invoke({"input": "what is Acne?"})

#------------------------ 15. Print only the 'answer' part of the response dictionary----------------
print(response["answer"])