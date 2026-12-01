# make -C cv   ->  static/uploads/resume.pdf
../static/uploads/resume.pdf: cv.tex
	pdflatex -interaction=nonstopmode -halt-on-error cv.tex >/dev/null && pdflatex -interaction=nonstopmode cv.tex >/dev/null
	cp cv.pdf "$@"
clean:
	rm -f cv.aux cv.log cv.out cv.pdf
